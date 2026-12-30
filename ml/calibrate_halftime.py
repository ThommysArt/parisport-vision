"""Fit the halftime comparison from pre-August 2024 domestic replay rows."""

from datetime import date
import json
import sys

import numpy as np
from scipy.optimize import minimize
from scipy.special import log_softmax
from scipy.stats import skellam

games = json.load(sys.stdin)
end = (date(2024, 8, 1) - date(1970, 1, 1)).days
if any(g["d"] >= end for g in games):
    raise ValueError("Expected development predictions before August 2024")
rows = [g for g in games if min(g["halftime"]) >= 0]
x, y, h, a = np.array([g["rates"] + g["halftime"] for g in rows]).T
outcome = np.array([g["outcome"] for g in rows])
home = skellam.sf(a - h, 0.55 * x, 0.55 * y)
away = skellam.cdf(a - h - 1, 0.55 * x, 0.55 * y)
contrast = np.log(home / away) / 2
draw = np.log((1 - home - away) / np.sqrt(home * away))
gap = np.log(x / y) / 2
pace = np.log(x * y) / 2
lead = (h - a).clip(-2, 2)
goals = h + a
X = np.column_stack([
    contrast, gap, lead, np.sign(lead), gap * (lead == 0), gap * abs(lead),
    lead * pace, lead * (goals == 1), goals * gap, (goals == 0) * gap,
])
Z = np.column_stack([
    draw, np.ones(len(x)), pace, abs(lead), lead**2, lead * gap,
    lead == 0, goals == 0, goals, gap**2,
])


def objective(weights):
    win = contrast + X @ weights[:10]
    tie = draw + Z @ weights[10:]
    logs = log_softmax(np.column_stack([win, tie, -win]), axis=1)
    residual = np.exp(logs) - np.eye(3)[outcome]
    grad = np.r_[X.T @ (residual[:, 0] - residual[:, 2]), Z.T @ residual[:, 1]]
    loss = -logs[np.arange(len(rows)), outcome].sum()
    return loss + 20 * weights @ weights, grad + 40 * weights


fit = minimize(objective, np.zeros(20), jac=True, options={"gtol": 0.001})
if not fit.success:
    raise RuntimeError(fit.message)
weights = fit.x
weights[[0, 10]] += 1
print(len(rows), "games")
print("Contrast", weights[:10].round(3))
print("Draw", weights[10:].round(3))
