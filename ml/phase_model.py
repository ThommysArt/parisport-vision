"""Chronological component forecasts and per-question corrections.

Keep all scheduled decisions, including missing estimates. The baseline
must itself be a chronological replay. Share coefficients between the two
players by orienting all of their inputs toward the subject of the line.
"""

import argparse
import json
from pathlib import Path

import numpy as np
from multitask import dimensions, reconcile, result, year

# Index of first paired line and number of lines per side.
PAIRS = {"Football": (7, 4), "NBA": (2, 7), "ATP": (5, 4), "WTA": (5, 4)}


def parts(g):
    e = g["events"]
    tour = g["tour"]
    split, n = PAIRS[tour]
    if tour == "Football":
        phase = g["phases"]
        if len(phase) != 72:
            raise ValueError("Rebuild with FOOTBALL_DETAIL")
        shared = []
        sides = [phase[:36], phase[36:]]
    else:
        shared, *sides = g["phases"]
    pieces = []
    for i, (s, o) in enumerate((sides, (sides[1], sides[0]))):
        j = split + i * n
        if tour in ("ATP", "WTA"):
            # Service opportunities -> first-serve misses -> double faults.
            # An opponent's failed hold is the receiver's break.
            games = e[3].get("mean", 0) / 2
            points = games * s[7]
            second = points * (1 - s[2])
            ace = points * (s[8] + o[11] + shared[0]) / 3
            pieces.append(
                [
                    points,
                    second,
                    ace,
                    second * s[12],
                    games * (1 - o[6]),
                    s[6] * o[6],
                    s[5] - o[5],
                    s[1] - o[1],
                ]
            )
        elif tour == "NBA":
            # Shot volume and shrinkage-adjusted 2P, 3P and FT conversion.
            pieces.append(
                [
                    2 * (s[5] - s[6]) * s[8],
                    3 * s[6] * s[9],
                    s[7] * s[10],
                    s[11],
                    s[12],
                    s[13] + s[14],
                    s[15] / max(1, s[16]),
                    s[4] / max(1, s[1]),
                ]
            )
        else:
            # Touches in the box -> attempts -> on target -> goals.
            attempts = (e[j + 2].get("mean", 0) + s[20] + 0.45 * s[2]) / 3
            target = attempts * (s[21] + 0.7) / (s[20] + 2)
            conversion = (s[7] + 0.7) / (s[6] + s[7] + 2)
            pieces.append(
                [
                    attempts,
                    target,
                    target * conversion,
                    s[4] * 0.1,
                    s[5] * 0.35,
                    s[19] * s[1],
                    s[2] / max(1, s[9]),
                    s[22] - o[23],
                ]
            )
    return shared, [list(s) + p for s, p in zip(sides, pieces, strict=True)], pieces


def matrices(games):
    tour = games[0]["tour"]
    split, n = PAIRS[tour]
    common = []
    sides = [[], []]
    for g in games:
        events = g["events"]
        shared, features, estimates = parts(g)
        g["components"] = estimates
        p = (
            result(events[0])
            if events[0].get("p") is not None
            else ([0] * 3 if tour == "Football" else [0] * 2)
        )
        global_lines = [
            v
            for e in events[1:split]
            for v in (e.get("p", -1), e.get("mean", -1), e.get("line", 0))
        ]
        common.append([*shared, *global_lines, max(p), abs(p[0] - p[-1])])
        for i in [0, 1]:
            j = split + i * n
            lines = [
                v
                for e in events[j : j + n]
                for v in (e.get("p", -1), e.get("mean", -1), e.get("line", 0))
            ]
            side = 1 - i if tour in ("ATP", "WTA") else i * (len(p) - 1)
            sides[i].append([p[side], *lines, *features[i]])
    x, a, b = map(np.asarray, (common, *sides))
    return np.column_stack((x, a, b)), np.column_stack((x, b, a))


def residual(x, dates, p, y, observed, penalty):
    # Fit the residual of each previous out-of-sample forecast, scaling
    # only from earlier observations. Shrink heavily for short histories.
    out = p.copy()
    for current in np.unique(dates)[1:]:
        tr = (dates < current) & observed
        test = dates == current
        if tr.sum() < 500:
            continue
        train = x[tr]
        mu = train.mean(0)
        sigma = train.std(0)
        sigma[sigma < 1e-5] = 1
        z = np.clip((train - mu) / sigma, -4, 4)
        w = 0.85 ** (current - dates[tr] - 1)
        rhs = y[tr] - p[tr]
        intercept = (w @ rhs) / (w.sum() + 500)
        wz = z.T * w
        beta = np.linalg.solve(
            wz @ z + np.eye(x.shape[1]) * penalty, wz @ (rhs - intercept)
        )
        out[test] += intercept + np.clip((x[test] - mu) / sigma, -4, 4) @ beta
    return out


def fit(games, penalty=2500):
    classes, total = dimensions(games)
    split, n = PAIRS[games[0]["tour"]]
    if total != split + 2 * n:
        raise ValueError("Unexpected event layout")
    a, b = matrices(games)
    both = np.vstack((a, b))
    dates = np.asarray([year(g) for g in games])
    for j in range(split + n):
        paired = j >= split
        rows = [g["events"][j] for g in games]
        if paired:
            rows.extend(g["events"][j + n] for g in games)
        observed = np.array(
            [e.get("p") is not None and e.get("actual") is not None for e in rows]
        )
        if j == 0:
            p = np.array(
                [result(e) if e.get("p") is not None else [0] * classes for e in rows]
            )
            y = np.eye(classes)[[e.get("actual") or 0 for e in rows]]
            updated = np.clip(residual(a, dates, p, y, observed, penalty), 0.002, 0.998)
            updated /= updated.sum(1, keepdims=True)
            for e, v in zip(rows, updated, strict=True):
                if e.get("p") is not None:
                    e["p"] = v.tolist() if isinstance(e["p"], list) else float(v[1])
            continue
        x = both if paired else a
        time = np.tile(dates, 2) if paired else dates
        numeric = any(e.get("mean") is not None for e in rows)
        p = np.array([[e.get("p") or 0, e.get("mean") or 0] for e in rows], dtype=float)
        y = np.array(
            [
                [float((e.get("actual") or 0) > e.get("line", 0)), e.get("actual") or 0]
                for e in rows
            ]
        )
        updated = residual(x, time, p, y, observed, penalty)
        for e, v in zip(rows, updated, strict=True):
            if e.get("p") is None:
                continue
            e["p"] = float(np.clip(v[0], 0.002, 0.998))
            if numeric and "mean" in e:
                e["mean"] = max(0, float(v[1]))
    for g in games:
        reconcile(g)
        del g["phases"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--penalty", type=float, default=2500)
    args = parser.parse_args()
    with args.input.open() as f:
        games = [json.loads(line) for line in f]
    fit(games, args.penalty)
    for game in games:
        print(json.dumps(game, separators=(",", ":"), allow_nan=False))
