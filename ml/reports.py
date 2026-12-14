"""Generate compact final-game comparisons from public season files."""

import csv, io, json, zipfile, datetime as dt
from courts import get, root, write, today
from collections import defaultdict

season = today.year if today.month >= 8 else today.year - 1
tag = f"{season % 100}{(season + 1) % 100}"
out = root / "packages/model"
football = {}
for code in json.loads((out / "competitions.json").read_text()):
    src = get(
        f"{today}-{code}.csv",
        f"https://www.football-data.co.uk/mmz4281/{tag}/{code}.csv",
    )
    for row in csv.DictReader(src.open(encoding="utf-8-sig", errors="replace")):
        if not row.get("FTHG") or not row.get("Date"):
            continue
        day = dt.datetime.strptime(row["Date"], "%d/%m/%Y").date()
        if abs((today - day).days) > 60:
            continue
        key = "|".join([code, row["HomeTeam"], row["AwayTeam"]])
        football[key] = [
            day.isoformat(),
            [int(row["FTHG"]), int(row["FTAG"])],
            row.get("Referee"),
            [
                [row.get(a), row.get(b)]
                for a, b in [
                    ("HTHG", "HTAG"),
                    ("HxG", "AxG"),
                    ("HS", "AS"),
                    ("HST", "AST"),
                    ("HC", "AC"),
                    ("HF", "AF"),
                    ("HY", "AY"),
                    ("HR", "AR"),
                ]
            ],
        ]
nba = {}
tag = f"{season}-{(season + 1) % 100}"
with zipfile.ZipFile(
    get(
        f"{today}-nba.zip",
        f"https://ballexclusives.com/wp-content/uploads/btl-data/seasons/nba-{tag}/btl-nba-{tag}.zip",
    )
) as z:

    def read(name):
        return csv.DictReader(
            io.TextIOWrapper(z.open(name + ".csv"), encoding="utf-8-sig")
        )

    for g in read("games"):
        if g["status"] != "Final":
            continue
        nba[g["event_id"]] = dict(
            home=g["home_abbr"],
            scores=[int(g["home_score"]), int(g["away_score"])],
            players=[[], []],
            late=[0, 0],
            second=[0, 0],
            bench=[0, 0],
            lead=[0, 0],
            stats={},
            streak=[0, 0],
            periods={},
        )
    for p in read("players"):
        game = nba.get(p["event_id"])
        if not game or p["did_not_play"] == "true":
            continue
        i = int(game["home"] != p["team_abbr"])
        if p["starter"] != "true":
            game["bench"][i] += int(p["PTS"] or 0)
        game["players"][i].append(
            [
                p["player"],
                p["position"],
                int(p["starter"] == "true"),
                *[
                    p[k]
                    for k in [
                        "MIN",
                        "PTS",
                        "REB",
                        "AST",
                        "3PT",
                        "FG",
                        "FT",
                        "STL",
                        "BLK",
                        "TO",
                        "OREB",
                        "DREB",
                        "PF",
                        "plus_minus",
                    ]
                ],
            ]
        )
    for row in read("team-stats"):
        game = nba.get(row["event_id"])
        if game and row["side"] in ("home", "away"):
            game["stats"].setdefault(row["stat"], [None, None])[
                int(row["side"] == "away")
            ] = row["value"]
    seq = defaultdict(lambda: [0, 0])
    for p in read("play-by-play"):
        gid = p["event_id"]
        game = nba.get(gid)
        if not game or p["scoring"] != "true" or not p["points"]:
            continue
        i = int(game["home"] != p["team_abbr"])
        q = int(p["period"])
        points = int(p["points"])
        margin = int(p["home_score"]) - int(p["away_score"])
        last, run = seq[gid]
        sign = 1 if i == 0 else -1
        run = points * sign + (run if run * sign > 0 else 0)
        game["lead"][i] = max(game["lead"][i], margin * sign)
        game["streak"][i] = max(game["streak"][i], abs(run))
        seq[gid] = [margin or last, run]
        if q >= 3:
            game["second"][i] += points
        clock = p["clock"].split(":")
        remaining = (float(clock[0]) * 60 if len(clock) == 2 else 0) + float(clock[-1])
        if q >= 4 and remaining <= 300 and abs(margin - sign * points) <= 5:
            game["late"][i] += points
        game["periods"].setdefault(
            str(q) + "." + str(1 + max(0, min(2, int((720 - remaining) / 240))))
            if q <= 4
            else "OT" + str(q - 4),
            [0, 0],
        )[i] += points
    for g in nba.values():
        g.pop("home")
        if [sum(pair[i] for pair in g["periods"].values()) for i in [0, 1]] != g[
            "scores"
        ]:
            for key in ["second", "streak", "late", "periods"]:
                g[key] = {} if key == "periods" else []
        if any(
            sum(int(p[4] or 0) for p in team) != score
            for team, score in zip(g["players"], g["scores"])
        ):
            g["bench"] = []
    print("Validated scoring series", sum(bool(g["periods"]) for g in nba.values()))
print(len(football), len(nba))
write(
    out / "result-supplements.json",
    {
        "football": json.dumps(football, separators=(",", ":")),
        "nba": json.dumps(nba, separators=(",", ":")),
    },
)
