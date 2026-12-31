"""Fit a joint result and scoring distribution to earlier replay forecasts.

Each class is a tuple of compatible outcomes observed in a previous year.
Marginalize the same distribution for the result and all scoring lines.
Keep the separate count estimates and remaining player forecasts untouched.
"""

import argparse
import json
from pathlib import Path

import numpy as np
from multitask import dimensions, result, year
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

# The replay schema places the winner first. The remaining fields describe
# scoring by each side, or total goals and both teams scoring in football.
LINES = {
    "Football": (1, 2, 3, 4, 5, 6),
    "NBA": (1, 2, 9),
    "ATP": (1, 3, 5, 9),
    "WTA": (1, 3, 5, 9),
}


def features(rows):
    x = list(result(rows[0]))
    for e in rows[1:]:
        x.extend([e["p"], e.get("mean", 0), e.get("line", 0)])
    return x


def observation(rows):
    if any(r.get("actual") is None for r in rows):
        return None
    return (rows[0]["actual"], *[int(r["actual"] > r.get("line", 0)) for r in rows[1:]])


def fit(games):
    classes, _ = dimensions(games)
    lines = LINES[games[0]["tour"]]
    groups, dates = [], []
    for g in games:
        rows = [g["events"][i] for i in (0, *lines)]
        if all(r.get("p") is not None for r in rows):
            groups.append(rows)
            dates.append(year(g))
    x = np.asarray([features(rows) for rows in groups])
    targets = [observation(rows) for rows in groups]
    dates = np.asarray(dates)
    for yr in np.unique(dates)[1:]:
        train = [i for i in np.flatnonzero(dates < yr) if targets[i] is not None]
        if len(train) < 500:
            continue
        states, y = np.unique([targets[i] for i in train], axis=0, return_inverse=True)
        if len(set(states[:, 0])) != classes:
            continue
        test = np.flatnonzero(dates == yr)
        model = make_pipeline(
            StandardScaler(), LogisticRegression(alpha=20, max_iter=400)
        )
        model.fit(x[train], y)
        columns = np.column_stack((np.eye(classes)[states[:, 0]], states[:, 1:]))
        marginal = model.predict_proba(x[test]) @ columns
        for i, p in zip(test, marginal, strict=True):
            rows = groups[i]
            rows[0]["p"] = (
                p[:classes].tolist() if isinstance(rows[0]["p"], list) else float(p[1])
            )
            for row, value in zip(rows[1:], p[classes:], strict=True):
                row["p"] = float(np.clip(value, 0, 1))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    args = parser.parse_args()
    with args.input.open() as stream:
        games = [json.loads(line) for line in stream]
    fit(games)
    for game in games:
        print(json.dumps(game, allow_nan=False, separators=(",", ":")))
