"""Chronological probability calibration for each non-winner line."""

import json
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np
from multitask import reconcile, year
from scipy.special import expit, logit


def calibrate(p, y, dates):
    out = p.copy()
    # Fit a slope and intercept relative to the original log odds.
    # Prior centered on the unmodified forecast. Shrink the effect for
    # rare, one-sided events and when history covers only a few matches.
    odds = logit(p.clip(0.001, 0.999))
    for current in np.unique(dates)[1:]:
        tr = (dates < current) & np.isfinite(y)
        if tr.sum() < 500:
            continue
        test = dates == current
        center = odds[tr].mean()
        z = np.column_stack((np.ones(len(p)), odds - center))
        x = z[tr]
        weight = 0.85 ** (current - 1 - dates[tr])
        delta = np.zeros(2)
        penalty = np.diag([60.0, 25.0])
        for _ in range(8):
            mu = expit(odds[tr] + x @ delta)
            h = (x.T * (weight * mu * (1 - mu))) @ x + penalty
            gradient = x.T @ (weight * (mu - y[tr])) + penalty @ delta
            delta -= np.linalg.solve(h, gradient)
            delta[1] = max(-1, delta[1])
            if np.linalg.norm(gradient) < 1e-6:
                break
        out[test] = expit(odds[test] + z[test] @ delta)
    return out


def apply(games):
    groups = defaultdict(list)
    for game in games:
        for e in game["events"][1:]:
            if e.get("p") is not None:
                groups[game["tour"], e["key"], e.get("line", 0)].append((year(game), e))
    for (_, _, line), rows in groups.items():
        p = np.array([e["p"] for _, e in rows], dtype=float)
        y = np.array(
            [
                np.nan if e.get("actual") is None else float(e["actual"] > line)
                for _, e in rows
            ]
        )
        updated = calibrate(p, y, np.array([d for d, _ in rows]))
        for (_, e), v in zip(rows, updated, strict=True):
            e["p"] = float(v)
    for game in games:
        reconcile(game)


if __name__ == "__main__":
    with Path(sys.argv[1]).open() as stream:
        games = [json.loads(line) for line in stream]
    apply(games)
    for game in games:
        print(json.dumps(game, separators=(",", ":"), allow_nan=False))
