"""Pre-match components for the event specialists. Only emit historical inputs."""

import argparse
import csv
import json
import re
import unicodedata
from collections import defaultdict, deque
from datetime import datetime
from pathlib import Path

import numpy as np


def normal(name):
    return re.sub("[^a-z]", "", unicodedata.normalize("NFD", name.lower()))


def charts(folder, tour):
    """Match Charting Project historical return and winner/error rates."""
    gender = "m" if tour == "ATP" else "w"
    rows = []
    for table, key, fields in [
        ("Overview", "set", ("serve_pts", "return_pts", "winners", "unforced")),
        (
            "ReturnOutcomes",
            "row",
            ("returnable", "in_play", "in_play_won", "total_shots"),
        ),
    ]:
        with (folder / f"charting-{gender}-stats-{table}.csv").open(
            encoding="utf-8-sig", errors="replace"
        ) as f:
            for r in csv.DictReader(f):
                if r[key] != "Total" or not all(r[k].isdigit() for k in fields):
                    continue
                values = [int(r[k]) for k in fields]
                rows.append(
                    (
                        r["match_id"][:8],
                        normal(r["player"]),
                        values + [0] * 4 if table == "Overview" else [0] * 4 + values,
                    )
                )
    return sorted(rows, reverse=True)


def hold(p):
    q = 1 - p
    return p**4 * (1 + 4 * q + 10 * q * q) + 20 * (p * q) ** 3 * p * p / (p * p + q * q)


def tennis(games, daily, folder):
    tour = games[0]["tour"]
    history = charts(folder, tour)
    chart = defaultdict(lambda: np.zeros(8))
    # Window blocks the target tournament and other same-date results.
    venue = defaultdict(lambda: np.zeros(4))
    form = defaultdict(lambda: deque(maxlen=24))
    seen = iter(games)
    prev = ""
    with daily.open() as f:
        for line in f:
            frame = json.loads(line)
            day = frame["day"]
            if day <= prev:
                raise ValueError("Unordered tennis schedule")
            prev = day
            while history and history[-1][0] < day:
                _, key, stats = history.pop()
                chart[key] += stats
            updates = []
            for idx, row in enumerate(frame["games"]):
                g = next(seen)
                if (
                    g["id"]
                    != f"{tour}-{day}-{row['tourney_id']}-{row['match_num']}-{idx}"
                ):
                    raise ValueError("Mismatched tennis event")
                sides = sorted(
                    ["winner", "loser"],
                    key=lambda k: row[k + "_name"].encode("utf-16-be"),
                )
                names = [row[k + "_name"] for k in sides]
                court = row["tourney_name"], row["surface"]
                total, aces, df, bp = venue[court]
                atp = tour == "ATP"
                ace0, df0 = (0.08, 0.036) if atp else (0.04, 0.05)
                speed = (aces + 1200 * ace0) / (total + 1200)
                shared = [
                    speed,
                    (df + 1200 * df0) / (total + 1200),
                    (bp + 120) / (total + 1200),
                    int(row["best_of"]) == 5,
                    row["surface"] == "Grass",
                    row["surface"] == "Clay",
                    row["round"] in ("SF", "F"),
                ]
                features = []
                for i, name in enumerate(names):
                    profile = frame["profiles"].get(name, {})
                    rival = frame["profiles"].get(names[1 - i], {})
                    s = profile.get("all", [0] * 12)
                    o = rival.get("all", [0] * 12)
                    first = (s[3] + 62) / (s[2] + 100)
                    firstwon = (s[4] + 69) / (s[3] + 100)
                    secondwon = (s[5] + 49) / (s[2] - s[3] + 100)
                    serve = first * firstwon + (1 - first) * secondwon
                    ret = (o[9] + 200 * (0.37 if atp else 0.43)) / (o[8] + 200)
                    win = 0.6 * serve + 0.4 * (1 - ret)
                    # Average points to finish a service game including deuce loops.
                    q = 1 - win
                    duration = (
                        4
                        + 1
                        - win**4
                        - q**4
                        + 10 * (win * q) ** 2
                        + 20 * (win * q) ** 3 * 2 / (1 - 2 * win * q)
                    )
                    recent = list(form[name])
                    sv, a, d, b, allowed, opp = (
                        map(sum, zip(*recent, strict=True)) if recent else [0] * 6
                    )
                    ss, rs, w, u, can, played, won, strokes = chart[normal(name)]
                    features.append(
                        [
                            np.log(float(row[sides[i] + "_rank"] or 150)),
                            profile.get("rating", [1500])[0],
                            first,
                            firstwon,
                            secondwon,
                            win,
                            hold(win),
                            duration,
                            (a + 300 * speed) / (sv + 300),
                            (d + 300 * df0) / (sv + 300),
                            (b + 30) / (sv + 300),
                            (allowed + 300 * speed) / (opp + 300),
                            (s[7] + 150 * df0) / (s[2] - s[3] + 60),
                            (s[10] + 15) / (s[11] + 25),
                            min(ss + rs, 5000),
                            (w + 40) / (ss + rs + 200),
                            (u + 40) / (ss + rs + 200),
                            (played + 75) / (can + 100),
                            (won + 50) / (played + 100),
                            (strokes + 400) / (played + 100),
                        ]
                    )
                    side = int(sides[i] == "loser")
                    a, b = row["stats"][side], row["stats"][1 - side]
                    values = [
                        a["svpt"],
                        a["ace"],
                        a["df"],
                        a["bpFaced"],
                        b["ace"],
                        b["svpt"],
                    ]
                    if None not in values and min(values[0], values[-1]) >= 12:
                        updates.append((name, court, values))
                g["phases"] = [shared, *features]
            for name, court, values in updates:
                form[name].append(values)
                venue[court] += values[:4]
    if next(seen, None) is not None:
        raise ValueError("Missing daily records")


NBA_CODES = {
    "GS": "GSW",
    "SA": "SAS",
    "NO": "NOP",
    "NY": "NYK",
    "UTAH": "UTA",
    "WSH": "WAS",
    "PHO": "PHX",
    "BKN": "BKN",
    "BRK": "BKN",
}


def nba_shots(folder, cache):
    # Join in past games only. Retain the ESPN line when no unique NBA
    # row exists. Never join by a scored point, attempt or minute total.
    other = {}
    fields = (
        "fieldGoalsAttempted",
        "fieldGoalsMade",
        "threePointersAttempted",
        "threePointersMade",
        "freeThrowsAttempted",
        "freeThrowsMade",
        "reboundsOffensive",
        "reboundsDefensive",
        "turnovers",
        "foulsPersonal",
    )
    for path in sorted(folder.glob("regular_season_box_scores_*.csv")):
        with path.open(encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                if not r["minutes"] or r["game_date"] < "2014":
                    continue
                key = r["game_date"], r["teamTricode"], normal(r["personName"])
                other[key] = (
                    None if key in other else [int(float(r[k])) for k in fields]
                )
    if not other:
        raise ValueError("Missing NBA archive")
    rows = {}
    espn = (
        "field_goals_attempted",
        "field_goals_made",
        "three_point_field_goals_attempted",
        "three_point_field_goals_made",
        "free_throws_attempted",
        "free_throws_made",
        "offensive_rebounds",
        "defensive_rebounds",
        "turnovers",
        "fouls",
    )
    for path in sorted(cache.glob("player_box_*.csv")):
        with path.open(encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                if r["season_type"] != "2" or r["did_not_play"] != "false":
                    continue
                code = r["team_abbreviation"]
                key = (
                    r["game_date"],
                    NBA_CODES.get(code, code),
                    normal(r["athlete_display_name"]),
                )
                second = other.get(key)
                if second is None and not all(r[k].isdigit() for k in espn):
                    continue
                values = second if second is not None else [int(r[k]) for k in espn]
                rows[r["game_id"], r["team_id"], r["athlete_id"]] = [
                    *values,
                    r["starter"] == "true",
                    second is not None,
                ]
    return rows


def basketball(games, folder, cache, boxes):
    shots = nba_shots(folder, cache)
    rows = json.loads(boxes.read_bytes())
    schedule = json.loads((cache / "nba-replay.json").read_bytes())
    index = {g["id"]: g for g in games}
    history = defaultdict(lambda: deque(maxlen=32))
    for key, (stamp, a, b, _) in sorted(schedule.items(), key=lambda x: x[1][0]):
        now = datetime.fromisoformat(stamp).timestamp() / 86400
        features = []
        for side in (a, b):
            team = side[0]
            prev = [r for r in reversed(history[team]) if 0.25 <= now - r[0] <= 100][
                :15
            ]
            pool = defaultdict(float)
            for _, _, _, box in prev[:5]:
                for p in box:
                    pool[p[0]] += p[1] + 1.3 * p[2]
            leader = max(pool, key=pool.get, default=None)
            data = []
            pace = []
            for _, gid, s, box in prev:
                for p in box:
                    if p[0] == leader and (gid, team, leader) in shots:
                        data.append([*shots[gid, team, leader], *p[1:]])
                pace.append([s[7], s[5], s[6], s[8], s[2], s[3]])
            (
                attempts,
                made,
                threes,
                triples,
                fts,
                ft,
                oreb,
                dreb,
                to,
                fouls,
                starts,
                coverage,
                points,
                assists,
                reb,
                _,
                minutes,
            ) = np.mean(data, axis=0) if data else np.zeros(17)
            two = (made - triples + 2.6) / (attempts - threes + 5)
            three = (triples + 1.8) / (threes + 5)
            free = (ft + 3.9) / (fts + 5)
            usage = attempts + 0.44 * fts + to
            expected = 2 * (attempts - threes) * two + 3 * threes * three + fts * free
            features.append(
                [
                    len(data),
                    minutes,
                    starts,
                    coverage,
                    usage,
                    attempts,
                    threes,
                    fts,
                    two,
                    three,
                    free,
                    expected,
                    three * threes,
                    oreb,
                    dreb,
                    assists,
                    to,
                    fouls,
                    points,
                    reb,
                    *[
                        sum(r[j] > line for r in data) / max(len(data), 1)
                        for j, line in [(12, 19.5), (13, 4.5), (14, 5.5), (3, 1.5)]
                    ],
                    *(np.mean(pace, axis=0) if pace else np.zeros(6)),
                ]
            )
            history[team].append((now, key, side, rows.get(key, {}).get(team, [])))
        if key in index:
            index[key]["phases"] = [[], *features]
    if any("phases" not in g for g in games):
        raise ValueError("Missing NBA schedule rows")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--daily", type=Path)
    parser.add_argument("--cache", type=Path, default=Path(".court-cache"))
    parser.add_argument("--boxes", type=Path)
    args = parser.parse_args()
    with args.input.open() as f:
        games = [json.loads(line) for line in f]
    if games[0]["tour"] == "NBA":
        basketball(games, args.folder, args.cache, args.boxes)
    else:
        tennis(games, args.daily, args.folder)
    for game in games:
        print(json.dumps(game, separators=(",", ":"), allow_nan=False))
