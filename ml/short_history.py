"""Issue explicitly identified fallback estimates without reading settlements.

Tennis uses results from earlier seasons with similar rank gaps, surface
and format. NBA uses the same previously selected leader's earlier logs.
"""

import argparse
import csv
import json
import re
from pathlib import Path

import numpy as np
from multitask import year


def adjust_cohort(games):
    """Correct event bias among previously forecast short-history players."""
    # Work on raw cohort residuals. Record a year's evidence only after
    # issuing every forecast in that year, including both players.
    from collections import defaultdict

    by_year = defaultdict(list)
    for game in games:
        for event in game["events"][1:]:
            if event.get("fallback"):
                by_year[year(game)].append(event)
    evidence = defaultdict(lambda: [0, 0.0, 0.0])
    for _, events in sorted(by_year.items()):
        pending = []
        for e in events:
            key = e["key"], e.get("line")
            n, bias, error = evidence[key]
            p, mean = e["p"], e.get("mean")
            e["p"] = min(0.99, max(0.01, p + bias / (n + 60)))
            if mean is not None:
                e["mean"] = max(0, mean + error / (n + 60))
            y = e.get("actual")
            if y is not None:
                pending.append(
                    (
                        key,
                        int(y > (key[1] or 0)) - p,
                        y - mean if mean is not None else 0,
                    )
                )
        for key, delta, diff in pending:
            row = evidence[key]
            row[0] += 1
            row[1] += delta
            row[2] += diff


def training(folder, tour):
    records = []
    ranked_results = []
    suffix = "_wta" if tour == "WTA" else ""
    for season in (2014, 2015):
        with (folder / f"{season}{suffix}.csv").open(encoding="utf-8-sig") as src:
            for r in csv.DictReader(src):
                score = re.sub(r"\(\d+\)", "", r["score"]).split()
                if not score or any(not re.fullmatch(r"\d+-\d+", s) for s in score):
                    continue
                sets = [list(map(int, s.split("-"))) for s in score]
                best = int(r["best_of"])
                if (
                    best not in (3, 5)
                    or any(max(s) < 6 for s in sets)
                    or sum(a > b for a, b in sets) != (best + 1) // 2
                    or sets[-1][0] <= sets[-1][1]
                ):
                    continue
                ranks = r["winner_rank"], r["loser_rank"]
                if bool(ranks[0]) != bool(ranks[1]):
                    ranked_results.append((int(r["tourney_date"]), int(bool(ranks[0]))))
                fields = ("svpt", "ace", "df", "bpFaced", "bpSaved")
                if not all(r[p + k].isdigit() for k in fields for p in ("w_", "l_")):
                    continue
                a, b = [[int(r[p + k]) for k in fields] for p in ("w_", "l_")]
                if min(a[0], b[0]) < 12:
                    continue
                first = [sum(s[0] for s in sets), *a[1:3], b[3] - b[4]]
                second = [sum(s[1] for s in sets), *b[1:3], a[3] - a[4]]
                shared = [
                    int(len(sets) == best),
                    int(any(sum(s) == 13 for s in sets)),
                    first[0] + second[0],
                    a[0] + b[0],
                ]
                gap = np.log(float(ranks[1]) / float(ranks[0])) if all(ranks) else 0
                for sign, own, opp in ((1, first, second), (-1, second, first)):
                    records.append(
                        [
                            int(r["tourney_date"]),
                            best,
                            r["surface"] == "Grass",
                            r["surface"] == "Clay",
                            sign * gap,
                            int(sign == 1),
                            *shared,
                            *own,
                            *opp,
                            len(sets) - (best + 1) // 2,
                        ]
                    )
    return np.asarray(records), ranked_results


def tennis(games, folder, daily):
    tour = games[0]["tour"]
    data, ranked_results = training(folder, tour)
    stream = iter(games)
    with daily.open() as f:
        for line in f:
            frame = json.loads(line)
            for i, r in enumerate(frame["games"]):
                g = next(stream)
                if (
                    g["id"]
                    != f"{tour}-{frame['day']}-{r['tourney_id']}-{r['match_num']}-{i}"
                ):
                    raise ValueError("Mismatched tennis schedule")
                if all(e.get("p") is not None for e in g["events"]):
                    continue
                best = int(r["best_of"])
                eligible = data[(data[:, 0] < int(frame["day"])) & (data[:, 1] == best)]
                if len(eligible) < 200:
                    continue
                sides = sorted(
                    ["winner", "loser"],
                    key=lambda k: r[k + "_name"].encode("utf-16-be"),
                )
                a, b = [r[k + "_rank"] for k in sides]
                # Missing ranks are a separate cohort. Giving an unranked
                # newcomer an arbitrary numerical rank can reverse the pick.
                known = int(bool(a)) - int(bool(b))
                gap = np.log(float(b) / float(a)) if a and b else 0
                dist = (eligible[:, 4] - gap) ** 2 + 1.5 * (
                    (eligible[:, 2] != (r["surface"] == "Grass"))
                    | (eligible[:, 3] != (r["surface"] == "Clay"))
                )
                weight = np.exp(-0.5 * dist)
                weight /= weight.sum()
                if known:
                    # Most unranked entrants have scores but no point logs.
                    # Reweight the two outcome groups with the smoothed
                    # historical frequency of the ranked side winning.
                    prior = [won for d, won in ranked_results if d < int(frame["day"])]
                    if len(prior) < 20:
                        continue
                    prob = (sum(prior) + 10) / (len(prior) + 20)
                    favored = eligible[:, 5] == int(known > 0)
                    weight[favored] *= prob / weight[favored].sum()
                    weight[~favored] *= (1 - prob) / weight[~favored].sum()
                for j, e in enumerate(g["events"]):
                    if e.get("p") is not None or (j == 0 and not (a or b)):
                        continue
                    y = eligible[:, 5 + j]
                    e["p"] = float(weight @ (y > e.get("line", 0)))
                    if "line" in e:
                        e["mean"] = float(weight @ y)
                    e["fallback"] = "earlier tournament cohort"
                if "sets" in g and g["sets"].get("p") is None:
                    probs = [
                        float(weight @ (eligible[:, -1] == i))
                        for i in range((best + 1) // 2)
                    ]
                    g["sets"].update(p=probs, mean=float(weight @ eligible[:, -1]))
    if next(stream, None) is not None:
        raise ValueError("Missing daily records")


def basketball(games, features):
    # Appearance-conditioned forecasts. No player history means no estimate.
    with features.open() as f:
        for game, line in zip(games, f, strict=True):
            info = json.loads(line)
            if info["id"] != game["id"] or info["day"] != game["day"]:
                raise ValueError("Mismatched NBA schedule")
            for s, start in zip(info["phases"][1:], (5, 12), strict=True):
                n = s[0]
                if not n:
                    continue
                for j, (mean, level, prob) in enumerate(
                    zip(
                        [s[11], s[15], s[13] + s[14], s[12]],
                        [19, 5, 6, 2],
                        [0.45, 0.44, 0.44, 0.5],
                        strict=True,
                    )
                ):
                    e = game["events"][start + j]
                    if e.get("p") is None:
                        e.update(
                            mean=(n * mean + 3 * level) / (n + 3),
                            p=(n * s[20 + j] + 3 * prob) / (n + 3),
                            fallback="prior rotation",
                        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("folder", type=Path)
    parser.add_argument("history", type=Path)
    args = parser.parse_args()
    with args.input.open() as f:
        games = [json.loads(line) for line in f]
    if games[0]["tour"] == "NBA":
        basketball(games, args.history)
    else:
        tennis(games, args.folder, args.history)
    adjust_cohort(games)
    for game in games:
        print(json.dumps(game, separators=(",", ":"), allow_nan=False))
