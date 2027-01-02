"""Test nonlinear interactions on out-of-sample residuals from the phase blend."""

import json
import sys
from pathlib import Path

import numpy as np
from multitask import dimensions, reconcile, result, year
from phase_blend import trust
from phase_model import PAIRS, matrices


def predict(x, dates, prior, truth, ok):
    from sklearn.ensemble import HistGradientBoostingRegressor

    change = np.zeros_like(prior)
    for yr in np.unique(dates)[1:]:
        tr = (dates < yr) & ok
        if tr.sum() < 1000:
            continue
        model = HistGradientBoostingRegressor(
            max_iter=22,
            max_leaf_nodes=5,
            min_samples_leaf=200,
            max_bins=48,
            learning_rate=0.1,
            l2_regularization=40,
            early_stopping=False,
            random_state=0,
        )
        model.fit(
            x[tr], truth[tr] - prior[tr], sample_weight=0.85 ** (yr - 1 - dates[tr])
        )
        change[dates == yr] = model.predict(x[dates == yr])
    candidate = (prior + change).clip(0.002, 0.998)
    return prior + trust(prior, candidate, truth, dates, ok) * (candidate - prior)


def refine(games, features):
    classes, n = dimensions(games)
    split, width = PAIRS[games[0]["tour"]]
    if n != split + 2 * width:
        raise ValueError("Unexpected event layout")
    a, b = features
    both = np.vstack((a, b))
    dates = np.array([year(g) for g in games])
    for j in range(split + width):
        paired = j >= split
        rows = [g["events"][j] for g in games]
        if paired:
            rows.extend(g["events"][j + width] for g in games)
        ok = np.array(
            [e.get("p") is not None and e.get("actual") is not None for e in rows]
        )
        actual = np.array([e.get("actual") or 0 for e in rows])
        if j == 0:
            p = np.array(
                [result(e) if e.get("p") is not None else [0] * classes for e in rows],
                dtype=float,
            )
            y = np.eye(classes)[actual]
            updated = np.column_stack(
                [predict(a, dates, p[:, k], y[:, k], ok) for k in range(classes)]
            )
            updated /= np.maximum(updated.sum(1, keepdims=True), 1e-10)
            for e, v in zip(rows, updated, strict=True):
                if e.get("p") is not None:
                    e["p"] = v.tolist() if isinstance(e["p"], list) else float(v[1])
        else:
            p = np.array([e.get("p") or 0 for e in rows], dtype=float)
            y = (actual > np.array([e.get("line", 0) for e in rows])).astype(float)
            updated = predict(
                both if paired else a, np.tile(dates, 2) if paired else dates, p, y, ok
            )
            for e, v in zip(rows, updated, strict=True):
                if e.get("p") is not None:
                    e["p"] = float(v)
    for game in games:
        reconcile(game)


if __name__ == "__main__":
    with Path(sys.argv[1]).open() as f:
        base = [json.loads(line) for line in f]
    features = matrices(base)
    ids = [(g["tour"], g["id"], g["day"]) for g in base]
    del base
    with Path(sys.argv[2]).open() as f:
        games = [json.loads(line) for line in f]
    if ids != [(g["tour"], g["id"], g["day"]) for g in games]:
        raise ValueError("Mismatched schedule")
    refine(games, features)
    for g in games:
        print(json.dumps(g, separators=(",", ":"), allow_nan=False))
