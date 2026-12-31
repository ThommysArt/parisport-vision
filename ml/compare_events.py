"""Chronological second-stage comparison using only pre-match event estimates.

Optional scikit-learn experiment. Inputs are the same JSONL files used for
event-coverage.mjs. Never use a target-game stat, box availability, or hit
flag as a predictor. Each sport has a fixed order of questions.
"""

import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def features(events):
    result = []
    for e in events:
        p = e.get("p")
        result.extend(p if isinstance(p, list) else [p if p is not None else -1])
        result.append(e.get("mean", -1))
    return result


def score(p, truth, multiclass):
    picks = p.argmax(axis=1) if multiclass else p[:, 1] >= 0.5
    order = np.argsort(-p.max(axis=1), stable=True)[: (len(p) * 85 + 99) // 100]
    return int((picks[order] == truth[order]).sum())


def label(row):
    return int(row["actual"] > row["line"]) if "line" in row else row["actual"]


def compare(games):
    cutoff = (date(2025, 9, 1) - date(1970, 1, 1)).days
    tours = sorted({g["tour"] for g in games})
    for tour in tours:
        data = [
            g
            for g in games
            if g["tour"] == tour and g["events"][0].get("p") is not None
        ]
        if len({tuple(e["key"] for e in g["events"]) for g in data}) != 1:
            raise ValueError("Inconsistent event order")
        leagues = sorted(
            {g.get("league") for g in data if g["day"] < cutoff and "league" in g}
        )
        x = np.asarray(
            [
                features(g["events"])
                + [int(g.get("league") == league) for league in leagues]
                for g in data
            ]
        )
        train = np.array([g["day"] < cutoff for g in data])
        if train.all() or not train.any():
            raise ValueError("Need matches on both sides of September 2025")
        for index, e in enumerate(data[0]["events"]):
            rows = [g["events"][index] for g in data]
            ok = np.array(
                [r.get("p") is not None and r.get("actual") is not None for r in rows]
            )
            before = ok & train
            after = ok & ~train
            if before.sum() < 200 or after.sum() < 100:
                continue

            y = np.array(
                [label(r) if keep else -1 for r, keep in zip(rows, ok, strict=True)]
            )

            def probs(r):
                p = r["p"]
                return p if isinstance(p, list) else [1 - p, p]

            base = np.array([probs(r) for r, keep in zip(rows, after) if keep])
            if len(set(y[before])) != base.shape[1]:
                continue

            def fit(model, x=x, y=y, before=before, after=after):
                return (
                    make_pipeline(StandardScaler(), model)
                    .fit(x[before], y[before])
                    .predict_proba(x[after])
                )

            linear = fit(LogisticRegression(alpha=20, max_iter=400))
            trees = fit(
                HistGradientBoostingClassifier(
                    max_iter=50, max_leaf_nodes=6, l2_regularization=10, random_state=42
                )
            )
            neural = fit(
                MLPClassifier(
                    hidden_layer_sizes=(24, 12),
                    alpha=1,
                    early_stopping=True,
                    random_state=42,
                )
            )
            blend = (linear + trees + neural + 3 * base) / 6

            print(
                tour,
                e["key"],
                index,
                int(before.sum()),
                len(base),
                *[
                    score(p, y[after], isinstance(e.get("p"), list))
                    for p in (base, linear, trees, neural, blend)
                ],
                flush=True,
            )


if __name__ == "__main__":
    compare(
        [
            json.loads(line)
            for path in sys.argv[1:]
            for line in Path(path).read_text().splitlines()
        ]
    )
