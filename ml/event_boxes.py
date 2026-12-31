"""Export local player observations, with no names or current roster fields."""

import csv
import io
import json
import sys
import zipfile
from collections import defaultdict
from datetime import date
from pathlib import Path

from courts import get, nba_history, today
from download import RAW
from fixture_names import align


def day(value):
    return (date.fromisoformat(value[:10]) - date(1970, 1, 1)).days


def nba(cache):
    boxes = defaultdict(lambda: defaultdict(list))
    for year in range(2015, today.year + 1 + (today.month >= 10)):
        filename = f"player_box_{year}.csv"
        source = cache / filename
        if not source.exists():
            get(
                source.resolve(),
                "https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_player_boxscores/"
                + filename,
            )
        with source.open(encoding="utf-8-sig") as file:
            for r in csv.DictReader(file):
                if r["season_type"] != "2" or r["did_not_play"] != "false":
                    continue
                stats = [
                    r[k]
                    for k in (
                        "points",
                        "assists",
                        "rebounds",
                        "three_point_field_goals_made",
                        "minutes",
                    )
                ]
                if any(v in ("NA", "") for v in stats) or float(stats[-1]) <= 0:
                    continue
                boxes[r["game_id"]][r["team_id"]].append(
                    [r["athlete_id"], *map(float, stats)]
                )
    return boxes


def appearances(path, files):
    codes = {
        "GB1": "E0",
        "ES1": "SP1",
        "IT1": "I1",
        "FR1": "F1",
        "L1": "D1",
        "TR1": "T1",
        "PO1": "P1",
        "NL1": "N1",
        "BE1": "B1",
        "SC1": "SC0",
        "EL": "CLUB",
        "CL": "CLUB",
        "UCOL": "CLUB",
        "ECLQ": "CLUB",
        "CLQ": "CLUB",
        "ELQ": "CLUB",
    }
    matches = []
    games = {}
    players = defaultdict(lambda: defaultdict(list))
    with zipfile.ZipFile(path) as z:

        def rows(name):
            return csv.DictReader(
                io.TextIOWrapper(z.open(name + ".csv"), encoding="utf8")
            )

        for r in rows("games"):
            if r["date"] < "2016-01-01" or r["competition_id"] not in codes:
                continue
            teams = [r["home_club_id"], r["away_club_id"]]
            matches.append(
                (r["game_id"], codes[r["competition_id"]], day(r["date"]), *teams)
            )
        fixtures, names = align(files, matches)
        for key, code, d, a, b in matches:
            h, v = names.get((code, a)), names.get((code, b))
            if (code, d, h, v) in fixtures:
                games[key] = (d, [a, b], h, v)
        for r in rows("appearances"):
            key = r["game_id"]
            if key not in games:
                continue
            values = [r[k] for k in ("goals", "assists", "minutes_played")]
            if not all(v.isdigit() for v in values) or int(values[-1]) <= 0:
                continue
            players[key][r["player_club_id"]].append(
                [r["player_id"], *map(int, values)]
            )
    for key, (d, teams, h, v) in games.items():
        boxes = [players[key][team] for team in teams]
        if all(len(box) >= 11 for box in boxes):
            yield [d, h, v, *boxes]


def historical_teams(files):
    from event_archive import LEAGUES

    matches = []
    for slug, code in zip(
        LEAGUES,
        ["E0", "SP1", "D1", "I1", "F1", "P1", "N1", "B1", "T1", "SC0", "E1"],
        strict=True,
    ):
        for path in (RAW / "global" / slug).glob("*.json"):
            for e in json.loads(path.read_bytes())["events"]:
                ids = {
                    side["homeAway"]: side["id"]
                    for side in e["competitions"][0]["competitors"]
                }
                if ids.keys() >= {"home", "away"}:
                    matches.append(
                        (e["id"], code, day(e["date"]), ids["home"], ids["away"])
                    )
    _, names = align(files, matches)
    return {team: name for (_, team), name in names.items()}


def summaries(folder, files):

    ids = json.loads(Path("packages/model/team-ids.json").read_text())
    # Historical ESPN names verified against the ordered home/away calendars.
    ids.update(historical_teams(files))
    countries = json.loads(Path("packages/model/countries.json").read_text())
    for path in sorted(folder.glob("*.json")):
        data = json.loads(path.read_bytes())
        c = data["header"]["competitions"][0]
        if c["status"]["type"]["name"] != "STATUS_FULL_TIME":
            continue
        teams, boxes = {}, {}
        for side in data.get("rosters", []):
            team = side["team"]
            name = team["displayName"]
            loc = side["homeAway"]
            teams[loc] = ids.get(team["id"], countries.get(name, name))
            box = []
            for player in side.get("roster", []):
                if not (player.get("starter") or player.get("subbedIn")):
                    continue
                s = {k["name"]: k["value"] for k in player.get("stats", [])}
                fields = [
                    s.get(k)
                    for k in (
                        "totalGoals",
                        "goalAssists",
                        "totalShots",
                        "shotsOnTarget",
                    )
                ]
                if None in fields:
                    continue
                box.append([player["athlete"]["id"], *fields[:2], None, *fields[2:]])
            boxes[loc] = box
        if all(len(boxes.get(k, [])) >= 11 for k in ("home", "away")):
            yield [
                day(c["date"]),
                teams["home"],
                teams["away"],
                boxes["home"],
                boxes["away"],
            ]


if __name__ == "__main__":
    if sys.argv[1] == "nba":
        nba_history(replay=True)
        json.dump(nba(Path(sys.argv[2])), sys.stdout)
    elif sys.argv[1] == "appearances":
        json.dump(list(appearances(Path(sys.argv[2]), sys.argv[3:])), sys.stdout)
    elif sys.argv[1] == "football":
        json.dump(
            {
                "appearances": json.loads(Path(sys.argv[2]).read_text()),
                "summaries": list(summaries(RAW / "events", sys.argv[3:])),
            },
            sys.stdout,
        )
    else:
        raise ValueError("Expected nba or football and a local archive path")
