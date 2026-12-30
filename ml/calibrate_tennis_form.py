"""Fit the tour-specific residuals on October–December 2019–23 only."""

from datetime import date
import json
import sys

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit, logit


def fit(rows):
    # Orient the match towards the eventual winner. Reversing the pair
    # negates both the predictors and the original winner log odds.
    x = np.array([row["features"] for row in rows]) * np.array(
        [1 if row["y"] == 0 else -1 for row in rows]
    )[:, None]
    baseline = logit([row["base"][row["y"]] for row in rows])
    if not np.isfinite(x).all() or not np.isfinite(baseline).all():
        raise ValueError("Invalid features or baseline forecast")

    def objective(weights):
        log_odds = baseline + x @ weights
        loss = np.logaddexp(0, -log_odds).mean() + 0.005 * (weights @ weights)
        gradient = 0.01 * weights - x.T @ expit(-log_odds) / len(x)
        return loss, gradient

    result = minimize(objective, np.zeros(3), jac=True)
    if not result.success:
        raise RuntimeError(result.message)
    return result.x.round(3)


if __name__ == "__main__":
    epoch = date(1970, 1, 1)
    data = {"ATP": [], "WTA": []}
    rank_gaps = []
    for line in sys.stdin:
        row = json.loads(line)
        stamp = date.fromordinal(epoch.toordinal() + row["day"])
        if not (2019 <= stamp.year <= 2023 and stamp.month >= 10):
            raise ValueError("Only October–December 2019–23 fixtures are eligible")
        if "rankGap" in row:
            rank_gaps.append(row["rankGap"] * (1 if row["y"] == 0 else -1))
        if "features" in row:
            data[row["tour"]].append(row)
    for tour, sample in data.items():
        if not sample:
            raise ValueError("Missing training fixtures for " + tour)
        print(tour, len(sample), fit(sample))
    if rank_gaps:
        gaps = np.clip(rank_gaps, -3, 3)
        if not np.isfinite(gaps).all():
            raise ValueError("Invalid rank inputs")

        def objective(w):
            z = gaps * w[0]
            loss = np.logaddexp(0, -z).mean() + 0.025 * w[0] ** 2
            gradient = 0.05 * w[0] - np.mean(gaps * expit(-z))
            return loss, np.array([gradient])

        result = minimize(objective, np.zeros(1), jac=True)
        if not result.success:
            raise RuntimeError(result.message)
        print("Ranks only", len(gaps), result.x.round(3))
