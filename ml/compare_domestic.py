"""Compare pre-match result classifiers on disjoint domestic replay periods.

Optional experiment only. Install scikit-learn==1.10.0 in the ML environment.
Pass the development and evaluation JSON exports of result-errors.mjs --halftime.
"""

import json
import sys
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def features(row):
    # Explicit allowlist. The replay also contains scores, halftime results,
    # diagnostic flags and losses, none of which are known before kickoff.
    when = date(1970, 1, 1) + timedelta(days=row["d"])
    history = row.get("surprises") or {}
    return [
        *np.log(row["probabilities"]),
        *np.log(row["combined"]),
        *row["rates"],
        row["historyWeight"],
        row["known"],
        history.get("margin", 0),
        history.get("finishing", 0),
        history.get("goals", 0),
        np.sin(when.month * np.pi / 6),
        np.cos(when.month * np.pi / 6),
        when.weekday() < 5,
    ]


def compare(train, test):
    cutoff = (date(2024, 8, 1) - date(1970, 1, 1)).days
    if max(r["d"] for r in train) >= cutoff or min(r["d"] for r in test) < cutoff:
        raise ValueError(
            "Expected development before August 2024 and evaluation from August 2024"
        )
    x, z = (np.array([features(r) for r in rows]) for rows in (train, test))
    y, actual = (np.array([r["outcome"] for r in rows]) for rows in (train, test))

    def predict(model, labels=y):
        return make_pipeline(StandardScaler(), model).fit(x, labels).predict_proba(z)

    def report(name, p, confidence=None):
        score = p.max(axis=1) if confidence is None else confidence
        order = np.argsort(-score, stable=True)
        hits = p.argmax(axis=1) == actual
        selected = order[: (7 * len(actual) + 9) // 10]
        loss = -np.log(p[np.arange(len(actual)), actual]).mean()
        print(name, int(hits.sum()), int(hits[selected].sum()), round(float(loss), 6))

    print(len(train), "training fixtures,", len(test), "evaluation fixtures")
    print("model hits hits@70% log_loss")
    base = np.array([r["combined"] for r in test])
    report("shipped", base)
    linear = predict(LogisticRegression(alpha=10, max_iter=500))
    report("logistic", linear)
    booster = HistGradientBoostingClassifier(
        max_iter=100,
        learning_rate=0.05,
        max_leaf_nodes=8,
        min_samples_leaf=150,
        l2_regularization=10,
        early_stopping=False,
        random_state=0,
    )
    trees = predict(booster)
    report("boosted", trees)
    neural = np.mean(
        [
            predict(
                MLPClassifier(
                    hidden_layer_sizes=(32, 16),
                    alpha=1,
                    batch_size=256,
                    early_stopping=True,
                    max_iter=150,
                    random_state=seed,
                )
            )
            for seed in range(8)
        ],
        axis=0,
    )
    report("neural", neural)
    report("ensemble", (base + linear + trees + neural) / 4)

    # Train a separate gate for *which* games to select. Leave the class
    # predictions and their log loss unchanged. Only development labels
    # identify historical misses.
    correct = np.array([np.argmax(r["combined"]) for r in train]) == y
    gate = predict(booster, correct)[:, 1]
    report("correctness_gate", base, gate)
    report("blended_gate", base, (gate + base.max(axis=1)) / 2)


if __name__ == "__main__":
    compare(*(json.loads(Path(path).read_text()) for path in sys.argv[1:]))
