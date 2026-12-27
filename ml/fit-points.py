"""Fit tennis point-margin layers and audit misses from cached annual CSVs.

Run with COURT_DATE matching the cache created by courts.py. Read-only.
Tournament start dates are shared by all rounds. Score a whole date before
updating any player. A winner-first row has target 1 with no intercept,
equivalent to also including the reversed row with target 0.
"""

import csv
import itertools
import math
import re
from collections import defaultdict

import numpy as np
from scipy.optimize import minimize
from scipy.special import expit

from courts import cache, today, year
from point_ratings import PointRatings


def matches(tour):
    records = []
    for season in range(2016, year + 1):
        prefix = today.isoformat() if season == year else ""
        name = f"{prefix}{season}" + ("_wta" if tour == "WTA" else "") + ".csv"
        with (cache / name).open(encoding="utf-8-sig") as src:
            for row in csv.DictReader(src):
                day = row["tourney_date"]
                score = row["score"]
                if len(day) != 8 or day >= today.strftime("%Y%m%d"):
                    continue
                if re.search(r"[A-Za-z\[]", score) or "Next Gen" in row["tourney_name"]:
                    continue

                def num(key):
                    return int(float(row[key] or 0))

                if min(num("w_svpt"), num("l_svpt")) < 12:
                    continue
                names = [row[p + "_name"] for p in ("winner", "loser")]
                ranks = [num(p + "_rank") for p in ("winner", "loser")]
                rates = [
                    (num(p + "_1stWon") + num(p + "_2ndWon")) / num(p + "_svpt")
                    for p in ("w", "l")
                ]
                if not all(0 <= p <= 1 for p in rates):
                    continue
                sets = re.findall(r"(\d+)-(\d+)", score)
                if not sets:
                    continue
                games = sum(int(a) - int(b) for a, b in sets)
                records.append((
                    int(day), num("match_num"), names, row["surface"], ranks,
                    rates, games, len(sets) == num("best_of"),
                ))
    return sorted(records, key=lambda x: x[:2])


def features(tour):
    state = PointRatings()
    played = defaultdict(int)
    previous = None
    for day, group in itertools.groupby(matches(tour), key=lambda x: x[0]):
        games = list(group)
        if previous and day // 10000 != previous:
            state.decay()
        previous = day // 10000
        for _, _, names, surface, ranks, rates, difference, decider in games:
            if min(played[n] for n in names) < 3 or surface not in state.surfaces:
                continue
            a, b = [state.ratings[n] for n in names]
            index = 2 + state.surfaces.index(surface)
            yield [
                day, 18 * (a[0] - b[0]), 18 * (a[1] - b[1]),
                18 * (a[index] - b[index]),
                math.log(ranks[1] / ranks[0]) if min(ranks) > 0 else 0,
                min(ranks) > 0, difference <= 0, decider,
            ]
        for _, _, names, surface, _, rates, _, _ in games:
            state.observe(names, surface, rates)
            for name in names:
                played[name] += 1


def fit(x):
    def loss(w):
        return np.logaddexp(0, -x @ w).mean() + 0.0004 * (w @ w)

    result = minimize(loss, np.zeros(x.shape[1]))
    if not result.success:
        raise RuntimeError(result.message)
    return result.x


def replay(tour):
    data = np.array(list(features(tour)))
    day = data[:, 0]
    early = (day >= 20180101) & (day < 20240101)
    check = (day >= 20240101) & (day < 20261001)
    group = data[check]
    print(tour, "fit", early.sum(), "test", len(group))
    if not len(group):
        raise ValueError("No evaluation data")
    ranked = [1, 3, 4]
    unranked = [1, 2, 3]
    w, v = [fit(data[early][:, cols]) for cols in (ranked, unranked)]
    print("ranked", w.round(3), "without rank", v.round(3))
    p = expit(np.where(group[:, 5], group[:, ranked] @ w, group[:, unranked] @ v))
    misses = p <= 0.5
    print("accuracy", 1 - misses.mean(), "Brier", ((1-p)**2).mean())
    # The following realized outcomes are diagnostic only. They are never
    # supplied as features for either training or prediction.
    for name, mask in (
        ("all", np.ones(len(group), dtype=bool)),
        ("under 60% confidence", np.abs(p - 0.5) < 0.1),
        ("95%+ confidence", np.abs(p - 0.5) >= 0.45),
        ("opposing fast and court ratings", group[:, 1] * group[:, 3] < 0),
        ("deciding set", group[:, 7] > 0),
        ("winner did not win more games", group[:, 6] > 0),
    ):
        print(name, int(misses[mask].sum()), "misses in", int(mask.sum()))


if __name__ == "__main__":
    for tour in ("ATP", "WTA"):
        replay(tour)
