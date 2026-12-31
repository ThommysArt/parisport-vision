"""Combine earlier out-of-sample results and audit each expert's errors.

One sport per run. All files must answer the same questions in the same
order. We learn separate weights for close calls, disagreements, limited
player data and confident forecasts. The audit never feeds back into the
same year's forecasts.
"""

import argparse
import json
from contextlib import ExitStack
from pathlib import Path

import numpy as np
from multitask import dimensions, export, reconcile, result, year


def align(g, other):
    if (g["tour"], g["id"], g["day"]) != (other["tour"], other["id"], other["day"]):
        raise ValueError("Mismatched fixture")
    for a, b in zip(g["events"], other["events"], strict=True):
        if any(a.get(k) != b.get(k) for k in ("key", "actual", "line")) or any(
            (a.get(k) is None) != (b.get(k) is None) for k in ("p", "mean")
        ):
            raise ValueError("Mismatched forecasts, observations or availability")


def probabilities(g, classes):
    return [
        *(
            result(g["events"][0])
            if g["events"][0].get("p") is not None
            else [0] * classes
        ),
        *(e.get("p") or 0 for e in g["events"][1:]),
    ]


def weights(losses, group, years, observed):
    # Differences in proper scores are paired on the same fixtures.
    # Pool small groups toward the per-task estimate and shrink toward
    # equal weights when evidence is sparse.
    output = np.zeros_like(losses)
    for yr in np.unique(years):
        test = years == yr
        train = (years < yr) & observed
        recency = 0.80 ** (yr - years[train] - 1)
        total = recency.sum()
        risk = recency @ losses[train] / (total + 500)
        for k in np.unique(group[test]):
            part = group[train] == k
            r = recency[part]
            local = (r @ losses[train][part] + 900 * risk) / (r.sum() + 900)
            # Bound concentration. One lucky stretch cannot remove an expert.
            v = np.exp(np.clip(-160 * (local - local.min()), -5, 0))
            output[test & (group == k)] = v / v.sum()
    return output


def metrics(p, truth, ok):
    hit = (p.argmax(axis=1) == truth) & ok
    y = np.eye(p.shape[1])[truth]
    loss = ((p - y) ** 2).sum(1) / 2
    return {
        "correct": int(hit.sum()),
        "verified": int(ok.sum()),
        "brier": round(float(loss[ok].mean()), 6) if ok.any() else None,
    }


def combine(games, pred, means, names):
    classes, n = dimensions(games)
    years = np.array([year(g) for g in games])
    # Input availability is known at forecast time. No box or actual here.
    sparse = np.array(
        [
            any(e.get("p") is None for e in g["events"][1:]) or g.get("history", 10) < 3
            for g in games
        ]
    )
    report = {}
    for j in range(n):
        rows = [g["events"][j] for g in games]
        issued = np.array([r.get("p") is not None for r in rows])
        ok = issued & np.array([r.get("actual") is not None for r in rows])
        if j == 0:
            p = pred[:, :, :classes]
            truth = np.array([int(r.get("actual") or 0) for r in rows])
            # Tennis winner probability is scalar and ties select the first player.
            if games[0]["tour"] in ("ATP", "WTA"):
                p = p[:, :, ::-1]
                truth = 1 - truth
        else:
            yes = pred[:, :, classes + j - 1]
            # Yes first for the predeclared >= 0.5 tie rule.
            p = np.stack([yes, 1 - yes], axis=2)
            truth = np.array(
                [int((r.get("actual") or 0) <= r.get("line", 0)) for r in rows]
            )
        target = np.eye(p.shape[2])[truth]
        loss = ((p - target[:, None, :]) ** 2).sum(2) / 2
        conflict = np.ptp(p.argmax(2), axis=1) > 0
        high = p.mean(1).max(1) >= 0.7
        group = np.where(conflict, 2, high.astype(int)) + 3 * sparse
        w = weights(loss, group, years, ok)
        mixed = (p * w[:, :, None]).sum(1)
        average = (means[:, :, j] * w).sum(1)
        # Compare each omission on the same questions, including mistakes
        # on fixtures where every expert agreed. No post-hoc switching.
        joined = metrics(mixed, truth, ok)
        detail = {}
        for i, name in enumerate(names):
            other = (mixed - w[:, i, None] * p[:, i]) / (1 - w[:, i, None])
            alone = metrics(p[:, i], truth, ok)
            alone["lost_without"] = (
                joined["correct"] - metrics(other, truth, ok)["correct"]
            )
            alone["weight"] = (
                round(float(w[issued, i].mean()), 4) if issued.any() else None
            )
            detail[name] = alone
        report[f"{j} {rows[0]['key']}"] = {
            "combined": joined,
            "experts": detail,
            "disagreement": metrics(mixed, truth, ok & conflict),
            "sparse": metrics(mixed, truth, ok & sparse),
            "latest_year": metrics(mixed, truth, ok & (years == years.max())),
            "all_wrong": int(((p.argmax(2) != truth[:, None]).all(1) & ok).sum()),
            "confident_misses": int(
                ((mixed.argmax(1) != truth) & ok & (mixed.max(1) >= 0.8)).sum()
            ),
        }
        for k in np.flatnonzero(issued):
            row = rows[k]
            if j:
                row["p"] = float(mixed[k, 0])
            elif isinstance(row["p"], list):
                row["p"] = mixed[k].tolist()
            else:
                row["p"] = float(mixed[k, 0])
            if "mean" in row:
                row["mean"] = float(average[k])
    for g in games:
        reconcile(g)
    return report


def run(files):
    if len(files) < 2:
        raise ValueError("Need at least two experts")
    games = []
    pred = []
    means = []
    for group in zip(*files, strict=True):
        records = [json.loads(line) for line in group]
        g = records[0]
        if not games:
            classes, _ = dimensions([g])
        for r in records[1:]:
            align(g, r)
        games.append(g)
        pred.append([probabilities(r, classes) for r in records])
        means.append([[e.get("mean", 0) for e in r["events"]] for r in records])
    return games, np.asarray(pred), np.asarray(means)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path, nargs="+")
    parser.add_argument("--audit", type=Path, required=True)
    args = parser.parse_args()
    with ExitStack() as stack:
        games, pred, means = run([stack.enter_context(f.open()) for f in args.inputs])
    report = combine(games, pred, means, [f.stem for f in args.inputs])
    args.audit.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    for g in games:
        print(json.dumps(export(g), separators=(",", ":"), allow_nan=False))
