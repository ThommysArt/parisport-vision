"""Refit WTA odds of playing a third set conditional on each possible winner."""

from datetime import date, timedelta
import json
from math import exp, isfinite
import sys


def fit(rows):
    # Intercept-only logistic regression with the initial model's conditional
    # odds as offset. At the optimum, expected and actual counts agree.
    sample = []
    for row in rows:
        day = date(1970, 1, 1) + timedelta(days=row["day"])
        if not (2019 <= day.year <= 2023 and day.month >= 10):
            raise ValueError("Only October–December 2019–23 fixtures are eligible")
        p = row["conditional"]
        if not (isfinite(p) and 0 < p < 1 and row["played"] in (0, 1)):
            raise ValueError("Invalid deciding-set observation")
        sample.append((p / (1 - p), row["played"]))
    count = sum(y for _, y in sample)
    if not 0 < count < len(sample):
        raise ValueError("Need both straight-set wins and deciding sets")
    lo, hi = -30, 30
    for _ in range(60):
        mid = (lo + hi) / 2
        scale = exp(mid)
        expected = sum(x * scale / (1 + x * scale) for x, _ in sample)
        if expected < count:
            lo = mid
        else:
            hi = mid
    return len(sample), count, round(exp(mid), 3)


if __name__ == "__main__":
    print("Matches, deciders, factor", *fit(map(json.loads, sys.stdin)))
