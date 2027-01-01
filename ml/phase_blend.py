"""Estimate how much each event should rely on component forecasts.

Only completed years can affect weights. The primary match-result
forecast stays fixed. Pool both sides of equivalent questions.
"""

import json
import sys
from pathlib import Path

import numpy as np
from expert_gate import align
from multitask import reconcile, year


def trust(prior, expert, truth, dates, ok):
    # Minimize historical squared loss for a convex combination with
    # regularization proportional to the baseline's squared error.
    weights = np.zeros(len(dates))
    delta = expert - prior
    error = truth - prior
    for current in np.unique(dates)[1:]:
        tr = ok & (dates < current)
        if tr.sum() < 500:
            continue
        w = 0.85 ** (current - dates[tr] - 1)
        advantage = w @ (delta[tr] * error[tr])
        penalty = 10 * (w @ np.square(error[tr])) / w.sum()
        denom = w @ np.square(delta[tr]) + penalty
        weights[dates == current] = np.clip(advantage / denom, 0, 1) if denom else 0
    return weights


def blend(games, other):
    by_key = {}
    for g, h in zip(games, other, strict=True):
        align(g, h)
        for e, f in zip(g["events"][1:], h["events"][1:], strict=True):
            if e.get("p") is not None:
                by_key.setdefault((e["key"], e.get("line")), []).append((year(g), e, f))
        g["components"] = h["components"]
    for (_, line), rows in by_key.items():
        dates = np.array([r[0] for r in rows])
        ok = np.array([r[1].get("actual") is not None for r in rows])
        actual = np.array([r[1].get("actual") or 0 for r in rows])
        for field in ("p", "mean"):
            present = np.array([r[1].get(field) is not None for r in rows])
            if not present.any():
                continue
            base = np.array([r[1].get(field) or 0 for r in rows])
            phase = np.array([r[2].get(field) or 0 for r in rows])
            y = actual if field == "mean" else (actual > (line or 0)).astype(float)
            w = trust(base, phase, y, dates, ok & present)
            for i in np.flatnonzero(present):
                rows[i][1][field] = float(base[i] + w[i] * (phase[i] - base[i]))
    for g in games:
        g.pop("phases", None)
        reconcile(g)


if __name__ == "__main__":
    with Path(sys.argv[1]).open() as a, Path(sys.argv[2]).open() as b:
        games = [json.loads(line) for line in a]
        blend(games, [json.loads(line) for line in b])
    for g in games:
        print(json.dumps(g, separators=(",", ":"), allow_nan=False))
