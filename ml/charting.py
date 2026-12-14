"""Derived 2026 rally data from Tennis Abstract MCP, CC BY-NC-SA 4.0.
See docs/court-evaluation.md for attribution, transformation and reuse terms.
"""

import csv
import json
import re
import unicodedata
from collections import defaultdict
from itertools import groupby
from courts import get, root, write, year, today

source = (
    "https://raw.githubusercontent.com/JeffSackmann/tennis_MatchChartingProject/master/"
)
alphabet = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_"


def normal(s):
    return re.sub("[^a-z]", "", unicodedata.normalize("NFD", s.lower()))


def encode(rows):
    # Three characters per point encode server, winner, second serve, placement,
    # rally length and finish. The raw shot sequences stay in the local cache.
    games = []
    sets = [[], []]
    count = [0, 0]
    last = 0
    by_stroke = [defaultdict(int), defaultdict(int)]
    for _, points in groupby(rows, lambda p: p["Gm#"].split(" ")[0]):
        tape = ""
        for p in points:
            if (
                p["PtWinner"] not in ("1", "2")
                or p["Svr"] not in ("1", "2")
                or int(p["Pt"]) != last + 1
            ):
                return
            last += 1
            server = int(p["Svr"]) - 1
            winner = int(p["PtWinner"]) - 1
            second = bool(p["2nd"])
            code = p["2nd"] or p["1st"]
            direction = {"4": 1, "5": 2, "6": 3}.get(code[:1], 0)
            shots = re.findall("[fbrsvzuoylhijgtkqm]", code.replace("w", ""))
            # A wide serve fault is a placement error, never a stroke.
            end = code[-1:]
            outcome = {"*": 1, "#": 2, "@": 3}.get(end, 0)
            if not shots and winner != server and second:
                outcome = 4
            if not shots and winner == server and end == "*":
                outcome = 5
            stroke = "fbrsvz".find(shots[-1]) + 1 if shots else 0
            for i, ch in enumerate(shots):
                side = (server + i + 1) % 2
                if ch in "fbrsvz":
                    by_stroke[side][ch] += 1
            rally = max(0, len(shots) + 1 - int(outcome in (2, 3, 4)))
            tape += (
                alphabet[server + 2 * winner + 4 * second + 8 * direction]
                + alphabet[min(63, rally)]
                + alphabet[outcome + 6 * stroke]
            )
        if not tape:
            return
        if [int(p["Gm1"]), int(p["Gm2"])] != count:
            return
        count[winner] += 1
        games.append(tape)
        if max(count) >= 6 and (abs(count[0] - count[1]) >= 2 or max(count) == 7):
            for i in [0, 1]:
                sets[i].append(count[i])
            count = [0, 0]
    if count != [0, 0] or not sets[0]:
        return
    return sets, ".".join(games), [[s[k] for k in "fbrsvz"] for s in by_stroke]


for sex, tour in [("m", "ATP"), ("w", "WTA")]:

    def load(suffix):
        name = f"charting-{sex}-{suffix}.csv"
        with get(f"{today}-{name}", source + name).open(
            encoding="utf-8-sig", errors="replace"
        ) as f:
            for row in csv.DictReader(f):
                if row["match_id"].startswith(str(year)):
                    yield row

    meta = {r["match_id"]: r for r in load("matches")}
    index = {}
    for mid, rows in groupby(load("points-2020s"), lambda p: p["match_id"]):
        if mid not in meta:
            continue
        info = meta[mid]
        try:
            normalized = encode(rows)
        except (ValueError, TypeError):
            continue
        if not normalized:
            continue
        sets, encoded, strokes = normalized
        players = [normal(info[f"Player {i}"]) for i in (1, 2)]
        key = "|".join(
            sorted(n + ":" + ",".join(map(str, sets[i])) for i, n in enumerate(players))
        )
        index.setdefault(key, []).append(
            [
                mid[:8],
                players[0],
                info["Surface"],
                info["Umpire"],
                info["Charted by"],
                encoded,
                strokes,
                [
                    info["Player 1"],
                    info["Player 2"],
                    info["Tournament"],
                    info["Round"],
                    info["Best of"],
                    info["Court"],
                ],
                sets,
            ]
        )
    print(tour, len(index))

    write(
        root / ("packages/model/chart-" + sex + ".json"),
        {"tape": json.dumps(index, ensure_ascii=False, separators=(",", ":"))},
    )
