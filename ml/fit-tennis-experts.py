"""Reproduce the paired career layers in tennisForecast.ts from courts.py's cache.

Serve and return evidence, Elo and age are taken from earlier events. Rank
comes from the tournament entry. Swapping the pair negates every feature,
so a winner-first logistic loss is equivalent to using both orientations.
"""

import csv
import itertools
import math
from collections import defaultdict

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit

from courts import cache
from point_ratings import PointRatings


def matches(tour):
    records = []
    for season in range(2016, 2024):
        name = str(season) + ("_wta" if tour == "WTA" else "") + ".csv"
        with (cache / name).open(encoding="utf-8-sig") as src:
            for row in csv.DictReader(src):
                if row["surface"] not in PointRatings.surfaces:
                    continue
                if any(x in row["score"] for x in ("RET", "W/O", "DEF", "[")):
                    continue
                if "Next Gen" in row["tourney_name"]:
                    continue

                def num(key):
                    return int(float(row[key] or 0))

                if min(num("w_svpt"), num("l_svpt")) < 12:
                    continue
                players = []
                for p, q, field in (("w_", "l_", "winner_"), ("l_", "w_", "loser_")):
                    values = np.array([
                        1, p == "w_", num(p + "svpt"),
                        num(p + "1stWon") + num(p + "2ndWon"), num(p + "ace"),
                        num(q + "svpt"),
                        num(q + "svpt") - num(q + "1stWon") - num(q + "2ndWon"),
                    ], dtype=float)
                    players.append((row[field + "name"], num(field + "rank"),
                                    float(row[field + "age"] or 0), values))
                records.append((int(row["tourney_date"]), num("match_num"),
                                row["surface"], players))
    return sorted(records, key=lambda x: x[:2])


def features(tour):
    ratings = PointRatings()
    profiles = defaultdict(lambda: defaultdict(lambda: np.zeros(7)))
    elo = defaultdict(float)
    ages = {}
    base = 0.64 if tour == "ATP" else 0.58
    previous = None
    for day, group in itertools.groupby(matches(tour), lambda x: x[0]):
        games = list(group)
        if previous and day // 10000 != previous:
            ratings.decay()
            for name in elo:
                elo[name] *= 0.8
                for counts in profiles[name].values():
                    counts *= 0.55
        previous = day // 10000

        for _, _, surface, pair in games:
            if day < 20180101 or min(profiles[p[0]]["all"][0] for p in pair) < 3:
                continue
            ranked = min(p[1] for p in pair) > 0

            def vector(name, rank, *_):
                # If either rank is missing all three rank differences vanish.
                r = rank if ranked else 100
                age = ages[name] or 26
                all_rows = profiles[name]["all"]
                n, wins, serves, won, _, returns, breaks = all_rows
                court = all_rows + profiles[name][surface]
                net = ((won + base * 350) / (serves + 350)
                       + (breaks + (1 - base) * 350) / (returns + 350) - 1)
                points = ratings.ratings[name]
                return np.array([
                    -math.log(r), (age - 26) / 5, math.log(n),
                    math.log(max(1, 20 / r)), math.log(min(1, 100 / r)),
                    max(0, 23 - age) / 4, max(0, age - 30) / 5, elo[name] * 0.00575,
                    math.log(court[0]), 18 * court[4] / court[2],
                    18 * points[0], 18 * points[2 + ratings.surfaces.index(surface)],
                    18 * net, math.log((wins + 4) / (n - wins + 4)),
                ])

            yield vector(*pair[0]) - vector(*pair[1])

        # All rounds can share the same tournament date.
        for _, _, surface, pair in games:
            a, b = [p[0] for p in pair]
            change = 24 * expit(-(elo[a] - elo[b]) * 0.00575)
            elo[a] += change
            elo[b] -= change
            ratings.observe([a, b], surface, [x[3] / x[2] for *_, x in pair])
            for name, _, age, values in pair:
                ages[name] = age
                for key in ("all", surface):
                    profiles[name][key] += values


def fit(x):
    def objective(w):
        scores = x @ w
        loss = np.logaddexp(0, -scores).mean() + 0.0004 * (w @ w)
        gradient = -np.mean(x * expit(-scores)[:, None], axis=0) + 0.0008 * w
        return loss, gradient

    result = minimize(objective, np.zeros(x.shape[1]), jac=True)
    if not result.success:
        raise RuntimeError(result.message)
    return np.round(result.x, 3).tolist()


if __name__ == "__main__":
    for tour in ("ATP", "WTA"):
        x = np.array(list(features(tour)))
        print(tour, len(x), "points", fit(x[:, :12]))
        print(tour, len(x), "record", fit(x[:, [*range(10), 12, 13]]))
