"""Fit the direct domestic strength difference on prior monthly forecasts.

Feed the JSON emitted by domestic-replay.mjs --calibrate on stdin.
No weights or data files are changed by this experiment.
"""
import json
import sys

import numpy as np
from scipy.optimize import minimize
from scipy.stats import skellam


def fit(rows):
    x, y, pace, offset, dependence = rows[:, :5].T
    features = rows[:, 5:]
    truth = 1 + np.sign(y - x).astype(int)
    index = (truth, np.arange(len(rows)))

    def objective(weights):
        gap = offset + features @ weights
        home = np.exp(pace + gap)
        away = np.exp(pace - gap)
        draw = skellam.pmf(0, home, away)
        win = skellam.sf(0, home, away)
        loss = 1 - win - draw
        shift = home * away * np.exp(-home - away) * dependence
        probabilities = np.array([win - shift, draw + 2 * shift, loss - shift])
        # Derivative w.r.t. half the log-rate difference at fixed log pace.
        dw = home * draw + away * skellam.pmf(1, home, away)
        dl = -away * draw - home * skellam.pmf(-1, home, away)
        ds = (away - home) * shift
        derivative = np.array([dw - ds, -dw - dl + 2 * ds, dl - ds])
        penalty = weights.copy()
        penalty[0] = 0
        p = probabilities[index]
        return (
            -np.log(p).sum() + 35 * (penalty @ penalty),
            features.T @ (-derivative[index] / p) + 70 * penalty,
        )

    result = minimize(
        objective, np.zeros(features.shape[1]), method="L-BFGS-B", jac=True
    )
    if not result.success:
        raise RuntimeError(result.message)
    return result.x


if __name__ == "__main__":
    data = np.asarray(json.load(sys.stdin), dtype=float)
    print(len(data), "training forecasts")
    print("Venue, ratings, short pressure, long pressure, conversion, record, form")
    print(fit(data).round(4))
