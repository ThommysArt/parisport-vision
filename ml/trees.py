"""Fit a shared gradient-boosted Poisson model. Export shallow trees for offline inference."""

from datetime import date
import io
import json
from pathlib import Path
import subprocess
import numpy as np


def train(data, cutoff, rounds=48):
    rows = data[data[:, 0] < cutoff]
    x = rows[:, 2:]
    y = rows[:, 1]
    bias = float(np.log(y.mean()))
    eta = np.full(y.shape, bias)
    trees = []
    # Quantile boundaries shared by all nodes. Split equality goes left.
    boundaries = [np.unique(np.quantile(col, np.arange(1, 24) / 24)) for col in x.T]
    # Include the observed lower level for rare indicator values.
    boundaries = [np.union1d(q, col.min()) for q, col in zip(boundaries, x.T)]
    bins = [np.searchsorted(q, col) for q, col in zip(boundaries, x.T)]

    def grow(idx, depth):
        g = residual[idx]
        h = mu[idx]
        gt, ht = g.sum(), h.sum()
        gain = gt * gt / (ht + 40) + 1.0
        split = None
        if depth and len(idx) >= 300:
            for j in range(1, len(bins)):
                ids = bins[j][idx]
                gl = np.bincount(ids, weights=g).cumsum()[:-1]
                hl = np.bincount(ids, weights=h).cumsum()[:-1]
                counts = np.bincount(ids).cumsum()[:-1]
                scores = gl**2 / (hl + 40) + (gt - gl) ** 2 / (ht - hl + 40)
                scores[(counts < 150) | (counts > len(idx) - 150)] = -np.inf
                if len(scores) and scores.max() > gain:
                    i = scores.argmax()
                    gain = scores[i]
                    split = j, float(boundaries[j][i])
        if split is None:
            leaf = float(0.13 * gt / (ht + 40))
            eta[idx] += leaf
            return leaf
        j, threshold = split
        left = x[idx, j] <= threshold
        return dict(
            feature=j,
            threshold=threshold,
            low=grow(idx[left], depth - 1),
            high=grow(idx[~left], depth - 1),
        )

    for _ in range(rounds):
        mu = np.exp(eta)
        residual = y - mu
        trees.append(grow(np.arange(len(y)), 3))
    return dict(cutoff=cutoff, count=len(y) // 2, bias=bias, trees=trees)


def models():
    release = json.loads(Path("packages/model/snapshot.json").read_text())["asOf"]
    data = np.loadtxt(
        io.BytesIO(subprocess.check_output(["node", "ml/vectors.mjs"])), delimiter=","
    )
    for day, path in [
        ("2025-08-01", "ml/trees-replay.json"),
        (release, "packages/model/trees.json"),
    ]:
        model = train(data, (date.fromisoformat(day) - date(1970, 1, 1)).days)
        yield day, path, model


if __name__ == "__main__":
    for day, path, model in models():
        Path(path).write_text(
            json.dumps(model, separators=(",", ":"), allow_nan=False) + "\n"
        )
        print(day, model["count"], len(model["trees"]), flush=True)
