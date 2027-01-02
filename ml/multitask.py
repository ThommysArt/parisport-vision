"""Chronological multi-task residual model for one sport of expert_inputs.py.

A shared nonlinear representation feeds three heads: result softmax,
event logits and standardized count residuals. The initial predictions
come from the simulator. Every head has its own observation mask.
"""

import argparse
import json
from datetime import date
from pathlib import Path

import numpy as np

EPOCH = date(1970, 1, 1).toordinal()


def year(g):
    return date.fromordinal(EPOCH + g["day"]).year


def dimensions(games):
    tours = {g["tour"] for g in games}
    schemas = {tuple(e["key"] for e in g["events"]) for g in games}
    if not games or len(tours) != 1 or len(schemas) != 1 or not games[0]["events"]:
        raise ValueError("Expected one sport and consistent questions")
    return 3 if games[0]["tour"] == "Football" else 2, len(games[0]["events"])


def result(e):
    p = e.get("p")
    return p if isinstance(p, list) else [1 - p, p]


def inputs(games, classes):
    rows = []
    for g in games:
        events = g["events"]
        winner = events[0]
        vector = result(winner) if winner.get("p") is not None else [0] * classes
        for e in events[1:]:
            p = e.get("p")
            vector = vector + [
                p if p is not None else -1,
                e.get("mean", -1),
                e.get("line", 0),
            ]
        rows.append(
            [
                *vector,
                *g.get("context", []),
                *g.get("rates", []),
                *(v for k in sorted(g.get("experts", {})) for v in g["experts"][k]),
            ]
        )
    return np.asarray(rows, dtype=np.float32)


def targets(games, classes, n):
    # No class or count residual for an unanswered question.
    width = classes + 2 * (n - 1)
    base = np.zeros((len(games), width), dtype=np.float32)
    y = np.zeros_like(base)
    mask = np.zeros_like(base)
    for i, g in enumerate(games):
        for j, e in enumerate(g["events"]):
            if e.get("p") is None:
                continue
            actual = e.get("actual")
            if j == 0:
                base[i, :classes] = result(e)
                if actual is not None:
                    y[i, int(actual)] = 1
                    mask[i, :classes] = 1
                continue
            k = classes + j - 1
            base[i, k] = e["p"]
            base[i, k + n - 1] = e.get("mean", 0)
            if actual is not None:
                y[i, k] = int(actual > e["line"]) if "line" in e else actual
                mask[i, k] = 1
                if "mean" in e:
                    y[i, k + n - 1] = actual
                    mask[i, k + n - 1] = 1
    return base, y, mask


def activate(z, classes, end):
    p = z.copy()
    scores = z[:, :classes]
    exp = np.exp(scores - scores.max(axis=1, keepdims=True))
    p[:, :classes] = exp / exp.sum(axis=1, keepdims=True)
    p[:, classes:end] = 1 / (1 + np.exp(-np.clip(z[:, classes:end], -25, 25)))
    return p


def fit_year(x, base, y, mask, classes, train, test, seed, epochs=10):
    """Fit on training rows only. Keep the forecast year's labels out of scaling too."""
    rng = np.random.default_rng(seed)
    end = (base.shape[1] + classes) // 2
    train_x = x[train]
    mu = train_x.mean(0)
    scale = train_x.std(0)
    scale[scale < 1e-5] = 1
    x = np.clip((x - mu) / scale, -4, 4)
    offset = np.zeros_like(base)
    offset[:, :classes] = np.log(np.clip(base[:, :classes], 0.01, 1))
    p = np.clip(base[:, classes:end], 0.015, 0.985)
    offset[:, classes:end] = np.log(p / (1 - p))
    target = y[train].copy()
    valid = mask[train]
    residual = (target[:, end:] - base[train, end:]) * valid[:, end:]
    sd = np.sqrt((residual**2).sum(0) / valid[:, end:].sum(0).clip(1)).clip(0.5)
    target[:, end:] = residual / sd
    width = 48
    params = [
        rng.normal(size=(x.shape[1], width)).astype("f")
        / np.float32(np.sqrt(x.shape[1])),
        np.zeros(width, "f"),
        np.zeros((width, base.shape[1]), "f"),
        np.zeros(base.shape[1], "f"),
    ]
    w, b, v, c = params
    first = [np.zeros_like(p) for p in params]
    second = [np.zeros_like(p) for p in params]
    step = 0
    for epoch in range(epochs):
        shuffle = rng.permutation(len(train))
        for start in range(0, len(train), 512):
            idx = shuffle[start : start + 512]
            batch = x[train[idx]]
            h = np.tanh(batch @ w + b)
            # Drop hidden units jointly for the event and winner tasks.
            keep = (rng.random(h.shape) < 0.85).astype("f") / 0.85
            output = activate(offset[train[idx]] + (h * keep) @ v + c, classes, end)
            delta = (output - target[idx]) * valid[idx]
            delta[:, :classes] *= 2
            # Huber derivative for normalized count error.
            delta[:, end:] = 0.18 * np.clip(delta[:, end:], -1, 1)
            delta /= len(idx)
            back = (delta @ v.T) * keep * (1 - h * h)
            step += 1
            grads = [batch.T @ back, back.sum(0), (h * keep).T @ delta, delta.sum(0)]
            for a, m, s, grad in zip(params, first, second, grads, strict=True):
                m *= 0.9
                m += 0.1 * grad
                s *= 0.999
                s += 0.001 * grad**2
                lr = 0.003 * (1 - 0.8 * epoch / epochs)
                a -= lr * (
                    m / (1 - 0.9**step) / (np.sqrt(s / (1 - 0.999**step)) + 1e-7)
                    + 0.01 * a
                )
    pred = activate(offset[test] + np.tanh(x[test] @ w + b) @ v + c, classes, end)
    pred[:, end:] = np.maximum(0, base[test, end:] + pred[:, end:] * sd)
    return pred


def apply(g, p, classes, n):
    for j, e in enumerate(g["events"]):
        if e.get("p") is None:
            continue
        if not j:
            e["p"] = p[:classes].tolist() if isinstance(e["p"], list) else float(p[1])
        else:
            e["p"] = float(p[classes + j - 1])
            if "mean" in e:
                e["mean"] = float(p[classes + n + j - 2])
    reconcile(g)


def reconcile(g):
    if g["tour"] == "Football":
        # Five thresholds share one physical goal total.
        goals = g["events"][1:6]
        if all("mean" in e for e in goals):
            mean = sum(e["mean"] for e in goals) / 5
            for e, prob in zip(
                goals, sorted([e["p"] for e in goals], reverse=True), strict=True
            ):
                e.update(mean=mean, p=prob)
    if g["tour"] == "NBA" and "mean" in g["events"][1]:
        g["events"][1]["mean"] = sum(g["events"][i]["mean"] for i in (2, 9))


def walk(games, epochs=10, winner_only=False):
    classes, n = dimensions(games)
    x = inputs(games, classes)
    base, y, mask = targets(games, classes, n)
    if winner_only:
        # Keep identical inputs, initialization, batches and optimizer.
        # Only the match result contributes to the gradients.
        mask[:, classes:] = 0
    years = np.asarray([year(g) for g in games])
    for current in sorted(set(years))[1:]:
        train = np.flatnonzero(years < current)
        test = np.flatnonzero(years == current)
        if len(train) < 500:
            continue
        pred = fit_year(
            x, base, y, mask, classes, train, test, 2027 + int(current), epochs
        )
        for i, p in zip(test, pred, strict=True):
            if winner_only:
                e = games[i]["events"][0]
                if e.get("p") is not None:
                    e["p"] = (
                        p[:classes].tolist()
                        if isinstance(e["p"], list)
                        else float(p[1])
                    )
            else:
                apply(games[i], p, classes, n)


def export(g):
    return {k: v for k, v in g.items() if k not in ("experts", "rates", "context")}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument(
        "--winner-only",
        action="store_true",
        help="Disable auxiliary event and count losses",
    )
    args = parser.parse_args()
    with args.input.open() as stream:
        games = [json.loads(line) for line in stream]
    walk(games, args.epochs, args.winner_only)
    for game in games:
        print(json.dumps(export(game), separators=(",", ":"), allow_nan=False))
