"""Refit the residuals around the pre-existing three-way price model."""
from datetime import date, timedelta
import json
import sys

import numpy as np
from scipy.optimize import minimize
from scipy.special import log_softmax

data = np.array(json.load(sys.stdin), dtype=float)
epoch = date(1970, 1, 1)
if not np.isfinite(data).all() or np.any(data[:, 0] >= (date(2024, 8, 1) - epoch).days):
    raise ValueError("Expected development predictions through July 2024")
month = np.array([(epoch + timedelta(days=int(d))).month for d in data[:, 0]])
y = data[:, -1].astype(int)


def contrasts(p):
    home, draw, away = np.log(p).T
    return (home - away) / 2, draw - (home + away) / 2


s, j = contrasts(data[:, 1:4])
g, d = contrasts(data[:, 4:7])
one = np.ones(len(g))
x = np.column_stack([one, g, s - g, (g - s) * abs(g)])
z = np.column_stack([one, d, j - d, g * g, abs(g), month == 1, month == 8, month == 5])


def objective(w):
    gap = 1.13 * g - 0.025 + x @ w[:4]
    tie = 1.13 * d + 0.065 + z @ w[4:]
    logs = log_softmax(np.column_stack([gap, tie, -gap]), axis=1)
    error = np.exp(logs) - np.eye(3)[y]
    gradient = np.r_[x.T @ (error[:, 0] - error[:, 2]), z.T @ error[:, 1]]
    return -logs[np.arange(len(y)), y].sum() + 20 * w @ w, gradient + 40 * w


fit = minimize(objective, np.zeros(12), jac=True, options={"gtol": 0.001})
if not fit.success:
    raise RuntimeError(fit.message)
print(len(y), "games")
print("Contrast", fit.x[:4].round(3))
print("Draw", fit.x[4:].round(3))
