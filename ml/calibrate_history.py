"""Refit the historical strength and pace layers on pre-August-2023 predictions.

Pipe domestic-replay.mjs --fit-history here. This never updates client weights.
"""

import json
import sys

import numpy as np
from scipy.optimize import minimize
from scipy.stats import skellam


def fit(rows):
    x, y, mean, gap, pace_offset, gap_offset, dc, strength, pace, w, t = rows.T
    result = (1 + np.sign(y - x)).astype(int)
    index = np.arange(len(rows)), result

    # A trainer consumes the same support-weighted rates as the client.
    def difference(params):
        bias, score, price, interaction = params
        full = bias + score * gap + strength * (
            0.217 * (1 - t) + t * (price + interaction * pace)
        )
        return gap + w * (np.clip(full, -1.5, 1.5) - gap)

    def common(params, z):
        bias, score, separation, price = params
        full = bias + score * mean + separation * z**2 + price * pace
        return mean + t * (full - mean)

    # First estimate the pace regression conditional on a strength-only fit.
    anchor = difference([-.003, .325, .208, 0])

    def counts(params):
        intensity = 2 * np.exp(common(params, anchor) + pace_offset) * np.cosh(
            anchor + gap_offset
        )
        return np.mean(intensity - (x + y) * np.log(intensity))

    tempo = minimize(counts, [0.1, 0.5, -0.1, 0.15], method="BFGS", tol=1e-6)
    if not tempo.success:
        raise RuntimeError(tempo.message)

    def loss(params):
        z = difference(params)
        mu = common(tempo.x, z) + pace_offset
        h = np.exp(mu + z + gap_offset)
        a = np.exp(mu - z - gap_offset)
        draw = skellam.pmf(0, h, a)
        win = skellam.sf(0, h, a)
        shift = np.minimum(h * a * dc, 0.95 * np.minimum(h, a)) * np.exp(-h - a)
        p = np.column_stack((win - shift, draw + 2 * shift, 1 - win - draw - shift))
        return -np.log(p[index]).mean()

    balance = minimize(loss, [-.003, .325, .208, 0], method="BFGS", tol=1e-6)
    if not balance.success:
        raise RuntimeError(balance.message)
    return tempo.x, balance.x


if __name__ == "__main__":
    data = np.asarray(json.load(sys.stdin), dtype=float)
    print(len(data), "training forecasts")
    tempo, balance = fit(data)
    print("Pace (intercept, model, gap², earlier totals)", tempo.round(5))
    print("Gap (intercept, model, earlier results, interaction)", balance.round(5))
