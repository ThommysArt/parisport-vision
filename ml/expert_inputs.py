"""Attach dated expert inputs to an event replay. No outcomes are changed.

The calendar, scheduled format and opening prices are pre-match inputs.
Only earlier dates can update team form, rotations, or court conditions.
"""

import argparse
import json
import sqlite3
from collections import defaultdict, deque
from datetime import date, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from statistics import fmean

from fixture_names import align
from tennis_context import attach

EPOCH = date(1970, 1, 1)


def average(values, default=0):
    values = [v for v in values if v is not None]
    return fmean(values) if values else default


def football_sheets(path, files):
    from football_codes import leagues

    with sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True) as db:
        games = []
        for mid, league, kind, day, a, b in db.execute("""
            SELECT match_id, competition_code, kind, local_date, home_team_id, away_team_id
            FROM matches JOIN teams ON home_team_id=team_id
            WHERE status='played' AND local_date>='2016-01-01' AND extra_time_played=0
        """):
            code = "INT" if kind == "nation" else leagues.get(league)
            if code:
                games.append((mid, code, (date.fromisoformat(day) - EPOCH).days, a, b))
        fixtures, names = align(files, games)
        mapping = {}
        for mid, code, day, a, b in games:
            key = (code, day, names.get((code, a)), names.get((code, b)))
            if key in fixtures:
                mapping[mid] = (key, a, b)

        lineup = defaultdict(set)
        for mid, team, player in db.execute(
            "SELECT match_id,team_id,player_id FROM match_players WHERE started=1"
        ):
            if mid in mapping:
                lineup[mid, team].add(player)
        xg = {
            (mid, t): x
            for mid, t, x in db.execute("""
            SELECT match_id,team_id,sum(xg) FROM shots
            GROUP BY match_id,team_id HAVING count(xg)=count(*)
        """)
            if mid in mapping
        }
        stats = {}
        for (
            mid,
            team,
            passes,
            accurate,
            possession,
            shots,
            target,
            cards,
            formation,
        ) in db.execute("""
            SELECT s.match_id,s.team_id,passes,accurate_passes,possession_percent,
                   shots,shots_on_target,red_cards,formation
            FROM match_team_statistics s LEFT JOIN match_team_sheets USING(match_id,team_id)
            WHERE layer='feed'
        """):
            if mid in mapping:
                stats[mid, team] = [
                    accurate / passes if passes and accurate is not None else None,
                    possession,
                    shots,
                    target,
                    cards,
                    xg.get((mid, team)),
                    formation,
                    lineup[mid, team],
                ]
        return {
            key: (stats.get((mid, a)), stats.get((mid, b)))
            for mid, (key, a, b) in mapping.items()
        }


def football(games, db, files):
    from train import consensus

    sheets = football_sheets(db, files) if db else {}
    prices = {(k, (d - EPOCH).days, a, b): v for (k, d, a, b), v in consensus().items()}
    fixtures = {}
    for file in files:
        for row in json.loads(file.read_bytes()):
            key = (row["code"], row.get("day", row.get("d")), row["home"], row["away"])
            fixtures[key] = row
    history = defaultdict(lambda: deque(maxlen=32))
    standings = defaultdict(int)
    # No team sheet, match stat or score on the target day enters its features.
    by_day = defaultdict(list)
    for g in games:
        by_day[g["day"]].append(g)
    for day, group in sorted(by_day.items()):
        updates = []
        for g in group:
            d, a, b = json.loads(g["id"])
            code = g["league"]
            key = (code, d, a, b)
            row = fixtures[key]
            if d != day:
                raise ValueError("Football date mismatch")
            season = (EPOCH + timedelta(days=day - 181)).year
            quote = prices.get(key)
            totals = row.get("totals") or {}
            g["rates"] = [totals.get(k, 1.35) for k in ("home", "away")]
            expert = {
                "opening": list(quote or [0] * 4),
                "calendar": [int(bool(row.get("neutral"))), (day % 365) / 365],
            }
            for i, (team, rival) in enumerate(((a, b), (b, a))):
                prior = [
                    r
                    for r in history[code, team]
                    if day - r[0] <= (720 if code == "INT" else 365)
                ]
                last = prior[-10:]
                stats = [r[4] for r in last if r[4]]
                opp = [r[5] for r in last if r[5]]
                repeat = [r[2] - r[3] for r in prior if r[1] == rival]
                form = [r[2] - r[3] for r in last]
                rest = min(30, day - last[-1][0]) if last else 30
                expert[f"form{i}"] = [
                    len(last),
                    average(form),
                    average(form[-3:]) - average(form),
                    average(repeat),
                    len(repeat),
                    rest,
                    sum(day - r[0] <= 14 for r in last),
                    standings[code, season, team],
                ]
                # Last known starting XI, never the target match's sheet.
                continuity = [
                    len(s[7] & t[7]) / 11
                    for s, t in pairwise(stats)
                    if len(s[7]) == len(t[7]) == 11
                ]
                expert[f"shape{i}"] = [
                    len(stats),
                    average(continuity),
                    average(
                        [s[6] == t[6] for s, t in pairwise(stats) if s[6] and t[6]]
                    ),
                    *[
                        average([s[k] for s in stats], base)
                        for k, base in enumerate((0.8, 50, 12, 4, 0.05, 1.35))
                    ],
                    *[
                        average([s[k] for s in opp], base)
                        for k, base in ((2, 12), (3, 4), (5, 1.35))
                    ],
                ]
                if row.get("score") is not None:
                    score = row["score"]
                    pair = sheets.get(key, (None, None))
                    updates.append(
                        (
                            code,
                            team,
                            (day, rival, score[i], score[1 - i], pair[i], pair[1 - i]),
                        )
                    )
            g["experts"] = expert
        for code, team, item in updates:
            history[code, team].append(item)
            standings[code, season, team] += (
                3 if item[2] > item[3] else int(item[2] == item[3])
            )


def basketball(games, archive, boxes):
    fixtures = json.loads(archive.read_bytes())
    players = json.loads(boxes.read_bytes())
    history = defaultdict(lambda: deque(maxlen=30))
    index = {g["id"]: g for g in games}
    for key, (stamp, a, b, _) in sorted(fixtures.items(), key=lambda x: x[1][0]):
        now = datetime.fromisoformat(stamp).timestamp() / 86400
        expert = {}
        for i, side in enumerate((a, b)):
            team = side[0]
            earlier = [x for x in history[team] if 0.25 <= now - x[0] <= 100][-15:]
            recent = earlier[-5:]
            lineups = [{p[0] for p in r[3] if p[5] >= 20} for r in recent if r[3]]
            common = [len(s & t) for s, t in pairwise(lineups)]
            played = defaultdict(float)
            for _, _, _, box, _ in recent:
                for p in box:
                    played[p[0]] += p[5]
            load = sum(played.values())
            expert[f"rotation{i}"] = [
                average(common),
                sum((x / (load or 1)) ** 2 for x in played.values()),
                len(played),
                sum(now - x[0] < 7 for x in earlier),
                sum(x[4] for x in recent),
            ]
            expert[f"style{i}"] = [
                *[
                    average([r[1][k] for r in earlier])
                    for k in (5, 7, 8, 9, 10, 11, 13, 14, 15, 16)
                ],
                average([r[1][1] - r[2][1] for r in recent]),
                average(
                    [r[1][1] - r[2][1] for r in earlier if r[2][0] == (a, b)[1 - i][0]]
                ),
            ]
        if key in index:
            if int(now) != index[key]["day"]:
                raise ValueError("NBA date mismatch")
            index[key]["experts"] = expert
        for i, side in enumerate((a, b)):
            history[side[0]].append(
                (now, side, (a, b)[1 - i], players.get(key, {}).get(side[0], []), i)
            )


def tennis(games, daily):
    with daily.open() as stream:
        attach(games, stream)
    # Tournament-level dates freeze the whole field together.
    with daily.open() as stream:
        it = iter(games)
        for line in stream:
            snapshot = json.loads(line)
            for row in snapshot["games"]:
                g = next(it)
                e = {"stage": [row["round"] in ("SF", "F"), row["round"] == "F"]}
                names = sorted(
                    [row["winner_name"], row["loser_name"]],
                    key=lambda x: x.encode("utf-16-be"),
                )
                for i, name in enumerate(names):
                    profile = snapshot["profiles"].get(name, {})
                    stats = profile.get("all", [0] * 12)
                    surface = profile.get(row["surface"], [0] * 12)
                    height, age, stamp, _, n = profile.get("bio", [0] * 5)
                    rest = (
                        g["day"] - (date.fromisoformat(str(stamp)) - EPOCH).days
                        if stamp
                        else 90
                    )
                    e[f"experience{i}"] = [
                        height or 180,
                        age or 25,
                        min(rest, 90),
                        min(n, 300),
                        (stats[1] + 5) / (stats[0] + 10),
                        (surface[1] + 4) / (surface[0] + 8),
                    ]
                    e[f"serve{i}"] = [
                        (stats[3] + 60) / (stats[2] + 100),
                        (stats[4] + 70) / (stats[3] + 100),
                        (stats[5] + 50) / (stats[2] - stats[3] + 100),
                        (stats[10] + 15) / (stats[11] + 25),
                    ]
                g["experts"] = e


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("--daily", type=Path)
    parser.add_argument("--boxes", type=Path)
    parser.add_argument("--schedule", type=Path)
    parser.add_argument("--db", type=Path)
    parser.add_argument("--fixtures", type=Path, nargs="+")
    args = parser.parse_args()
    games = [json.loads(line) for line in args.input.open()]
    sport = games[0]["tour"]
    if sport == "Football":
        football(games, args.db, args.fixtures)
    elif sport == "NBA":
        basketball(games, args.schedule, args.boxes)
    else:
        tennis(games, args.daily)
    for game in games:
        print(json.dumps(game, separators=(",", ":"), allow_nan=False))
