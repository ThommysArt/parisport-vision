"""Fit two halftime corrections using pre-match likelihood ratios through 2023."""

from datetime import date
import json
import sys

import numpy as np
from scipy.optimize import minimize
from scipy.special import log_softmax

data = np.array(json.load(sys.stdin), dtype=float)
end = (date(2024, 1, 1) - date(1970, 1, 1)).days
if not np.isfinite(data).all() or np.any(data[:, 0] >= end):
    raise ValueError("Expected development predictions through December 2023")
base = np.log(data[:, 1:4])
home, draw, away = np.log(data[:, 7:10] / data[:, 4:7]).T
gap = (home - away) / 2
tie = draw - (home + away) / 2
y = data[:, -1].astype(int)


def objective(w):
    offsets = np.column_stack([w[0] * gap, w[1] * tie, -w[0] * gap])
    logs = log_softmax(base + offsets, axis=1)
    error = np.exp(logs) - np.eye(3)[y]
    gradient = np.r_[gap @ (error[:, 0] - error[:, 2]), tie @ error[:, 1]]
    return -logs[np.arange(len(y)), y].sum() + 0.5 * w @ w, gradient + w


fit = minimize(objective, np.zeros(2), jac=True)
if not fit.success:
    raise RuntimeError(fit.message)
print(len(y), "games")
print("Contrast and draw", fit.x.round(2))
