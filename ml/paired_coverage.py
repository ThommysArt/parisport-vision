"""Resample complete UTC weeks for the international opening-price comparison.

Supply the same six JSON files, in the same order, as coverage.mjs --coverage 70
with priced international replays. The only counterfactual change is restoring
the original team probabilities on those games. Treat intervals as descriptive.
"""

import json
import sys
from pathlib import Path

import numpy as np


def paired(files, draws=1000):
    weeks, baseline, updated = [], [], []
    for path in files:
        for row in json.loads(Path(path).read_text()):
            if "combined" in row:
                day, p, outcome = row["d"], row["combined"], row["outcome"]
            else:
                day, p, outcome = row["day"], row.get("p"), row["y"]
            weeks.append((day + 3) // 7)
            if p is None:
                continue
            # The NBA export's team field is a margin, not a probability vector.
            prior = row.get("team")
            if not isinstance(prior, list):
                prior = p
            for sample, probabilities in ((baseline, prior), (updated, p)):
                confidence = max(probabilities)
                hit = probabilities.index(confidence) == outcome
                sample.append((confidence, hit, len(weeks) - 1))

    return resample(weeks, baseline, updated, draws, 70)


def resample(weeks, baseline, updated, draws, coverage):
    """Resample full weeks, reranking only verified answers within each draw."""
    unique, index, counts = np.unique(weeks, return_inverse=True, return_counts=True)
    rng = np.random.default_rng(20261230)
    n = len(unique)
    copies = rng.multinomial(n, np.full(n, 1 / n), size=draws)
    required = (coverage * (copies @ counts) + 99) // 100

    def accuracy(sample):
        sample.sort(key=lambda item: -item[0])
        hits = np.array([hit for _, hit, _ in sample])
        group = index[[i for _, _, i in sample]]
        values = []
        for weights, target in zip(copies, required, strict=True):
            multiplicity = weights[group]
            # One forecast can appear several times. Take only the copies
            # that fit before the new coverage boundary, preserving tie order.
            remaining = target - multiplicity.cumsum() + multiplicity
            selected = np.clip(remaining, 0, multiplicity)
            if selected.sum() != target:
                raise ValueError(
                    "Insufficient verified forecasts in a resampled schedule"
                )
            values.append((hits @ selected) / target)
        return np.array(values)

    current = accuracy(updated)
    return current, current - accuracy(baseline)


if __name__ == "__main__":
    accuracy, change = paired(sys.argv[1:])
    for name, values in [("accuracy", accuracy), ("paired change", change)]:
        print(name, np.quantile(values, [0.025, 0.975]))
