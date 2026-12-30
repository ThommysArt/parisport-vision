"""Fit market and pressure residuals on prior seasons only."""
from datetime import date
import json
import sys

import numpy as np
from scipy.optimize import minimize
from scipy.special import log_softmax

data = np.array(json.load(sys.stdin), dtype=float)
end = (date(2024, 8, 1) - date(1970, 1, 1)).days
if not np.isfinite(data).all() or np.any(data[:, 0] >= end):
    raise ValueError("Expected development predictions through July 2024")
base = np.log(data[:, 1:4])
margin, finishing, goals = data[:, 4:7].T
y = data[:, -1].astype(int)


def objective(w):
    gap = w[0] * margin + w[1] * finishing
    logs = log_softmax(base + np.column_stack([gap, w[2] * goals, -gap]), axis=1)
    error = np.exp(logs) - np.eye(3)[y]
    delta = error[:, 0] - error[:, 2]
    gradient = np.r_[margin @ delta, finishing @ delta, goals @ error[:, 1]]
    return -logs[np.arange(len(y)), y].sum() + 70 * w @ w, gradient + 140 * w


fit = minimize(objective, np.zeros(3), jac=True, options={"gtol": 0.001})
if not fit.success:
    raise RuntimeError(fit.message)
print(len(y), "games")
print("Margin, finishing and goals", fit.x.round(4))
