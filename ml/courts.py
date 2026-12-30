"""Generate compact court model inputs. Raw research data stays in the local cache."""

import csv
import datetime as dt
import json
import os
import pathlib
import time
import re
import unicodedata
import urllib.request
from collections import defaultdict

from point_ratings import PointRatings

root = pathlib.Path(__file__).resolve().parents[1]
cache = pathlib.Path(os.environ.get("COURT_CACHE", root / ".court-cache"))
cache.mkdir(exist_ok=True)
today = dt.date.fromisoformat(os.environ.get("COURT_DATE", dt.date.today().isoformat()))
year = today.year if today.month > 1 else today.year - 1


def get(path, url):
    target = cache / path
    if not target.exists():
        with urllib.request.urlopen(url, timeout=35) as res:
            data = res.read()
        target.write_bytes(data)
        time.sleep(0.25)
    return target


def write(path, data):
    path.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
        + "\n"
    )


def tennis(tour):
    history = []
    all_matches = []  # Store ALL match data, not just profiles
    match_rates = {}
    h2h = defaultdict(list)
    for season in range(2016, year + 1):
        file = str(season) + ("_wta" if tour == "WTA" else "") + ".csv"
        data = get(
            (today.isoformat() if season == year else "") + file,
            "https://stats.tennismylife.org/data/" + file,
        )
        with data.open(encoding="utf-8-sig") as src:
            history.extend(csv.DictReader(src))
    first = {}
    height = {}
    age = {}
    matches = {}
    counts = defaultdict(int)
    priors = defaultdict(lambda: [0, 0])
    recent = {}
    last_year = None

    def snapshot():
        def bio(name):
            h = height.get(name, 0)
            a, stamp = age.get(name, [0, 0])
            return [h, a, stamp, first[name], matches[name]]

        return {
            name: dict(
                v,
                bio=bio(name),
                points=[round(x, 6) for x in points.ratings[name]],
            )
            for name, v in profiles.items()
            if v["all"][0] >= 3
        }

    profiles = defaultdict(lambda: defaultdict(lambda: [0] * 12))
    ratings = defaultdict(lambda: 1500.0)
    points = PointRatings()
    validation = []
    frozen = None
    for row in sorted(
        history, key=lambda r: (r["tourney_date"], int(float(r["match_num"] or 0)))
    ):
        day = row["tourney_date"]
        if day >= today.strftime("%Y%m%d") or len(day) != 8:
            continue
        # Store ALL match data for evaluation
        all_matches.append({
            "day": day,
            "winner": row.get("winner_name", ""),
            "loser": row.get("loser_name", ""),
            "surface": row.get("surface", ""),
            "score": row.get("score", ""),
            "best_of": row.get("best_of", "3"),
            "tourney": row.get("tourney_name", ""),
            "round": row.get("round", ""),
        })
        if day >= str(year) + "1001" and frozen is None:
            frozen = snapshot()
        season = int(day[:4])
        if last_year is not None and season != last_year:
            points.decay()
            for name, stats in profiles.items():
                for key in ["all", "Hard", "Clay", "Grass", "Carpet"]:
                    if key in stats:
                        stats[key] = [round(x * 0.55, 3) for x in stats[key]]
                ratings[name] = 1500 + 0.8 * (ratings[name] - 1500)
                stats["rating"] = [round(ratings[name])]
        last_year = season
        for key in ("winner", "loser"):
            name = row[key + "_name"]
            first.setdefault(name, int(day))
            matches[name] = matches.get(name, 0) + 1
            if row[key + "_ht"] and 130 < float(row[key + "_ht"]) < 240:
                height[name] = round(float(row[key + "_ht"]))
            if row[key + "_age"] and 12 < float(row[key + "_age"]) < 65:
                age[name] = [float(row[key + "_age"]), int(day)]
        pairing = [row["winner_name"], row["loser_name"]]
        if not re.search("RET|W/O|DEF", row["score"]):
            h2h[tuple(sorted(pairing))].append((day, pairing[0], row["surface"]))
        if not row["w_svpt"] or not row["l_svpt"]:
            continue

        def num(key):
            return int(float(row[key] or 0))

        if min(num("w_svpt"), num("l_svpt")) < 12:
            continue
        names = [row[k + "_name"] for k in ("winner", "loser")]
        if day >= str(year) + "1001":
            validation.append(
                [
                    names,
                    row["surface"],
                    num("best_of"),
                    row["score"],
                    row["tourney_name"],
                    row["round"],
                    day,
                ]
            )
        counts[season] += 1
        if season == year:

            def clean(name):
                return re.sub("[^a-z]", "", unicodedata.normalize("NFD", name.lower()))

            sets = re.findall(r"(\d+)-(\d+)", row["score"])
            # Exact players and set scores, independently of feed order.
            key = "|".join(
                sorted(
                    clean(name) + ":" + ",".join(pair[i] for pair in sets)
                    for i, name in enumerate(names)
                )
            )

            def rate(n, d):
                return round(100 * n / d, 1) if d else None

            def summary(p):
                total = num(p + "svpt")
                first = num(p + "1stIn")
                opp = "l_" if p == "w_" else "w_"
                won = num(p + "1stWon") + num(p + "2ndWon")
                returned = num(opp + "svpt") - num(opp + "1stWon") - num(opp + "2ndWon")
                service_games = num(p + "SvGms")
                breaks = num(p + "bpFaced") - num(p + "bpSaved")
                return [
                    rate(first, total),
                    rate(num(p + "1stWon"), first),
                    rate(num(p + "2ndWon"), total - first),
                    rate(num(p + "1stWon") + num(p + "2ndWon"), total),
                    rate(num(p + "ace"), total),
                    rate(num(p + "df"), total),
                    rate(num(p + "bpSaved"), num(p + "bpFaced")),
                    rate(won + returned, total + num(opp + "svpt")),
                    rate(service_games - breaks, service_games)
                    if 0 <= breaks <= service_games
                    else None,
                    won,
                    returned,
                    num(p + "ace"),
                    num(p + "df"),
                    num(p + "bpSaved"),
                    num(p + "bpFaced"),
                    first,
                    total,
                    num(p + "1stWon"),
                    num(p + "2ndWon"),
                    service_games,
                ]

            match_rates.setdefault(key, []).append(
                [
                    day,
                    clean(names[0]),
                    summary("w_"),
                    summary("l_"),
                    row["surface"],
                    num("minutes"),
                    row["indoor"],
                    row["winner_hand"],
                    row["loser_hand"],
                    row["winner_rank"],
                    row["loser_rank"],
                    row["round"],
                    row["score"].split()[-1]
                    if re.search("RET|W/O|DEF", row["score"])
                    else "",
                    [row["tourney_name"], row["draw_size"], row["best_of"]],
                    *[
                        [
                            row[p + "_ioc"],
                            row[p + "_age"],
                            row[p + "_ht"],
                            row[p + "_rank_points"],
                            row[p + "_entry"],
                            row[p + "_seed"],
                            str(first[names[i]])[:4],
                            str(matches[names[i]] - 1),
                        ]
                        for i, p in enumerate(("winner", "loser"))
                    ],
                    [*names, row["tourney_id"], row["match_num"], row["score"]],
                ]
            )
        # No later opponent ratings enter this update. Do not treat retirements as form.
        if not any(k in row["score"] for k in ("RET", "W/O", "DEF")):
            delta = 24 / (1 + 10 ** ((ratings[names[0]] - ratings[names[1]]) / 400))
            ratings[names[0]] += delta
            ratings[names[1]] -= delta
            if "[" not in row["score"] and "Next Gen" not in row["tourney_name"]:
                points.observe(
                    names,
                    row["surface"],
                    [
                        (num(p + "_1stWon") + num(p + "_2ndWon")) / num(p + "_svpt")
                        for p in ("w", "l")
                    ],
                )
        for i, name in enumerate(names):
            recent[name] = season
            profiles[name]["rating"] = [round(ratings[name])]
            p, q = ("w_", "l_") if not i else ("l_", "w_")
            # Matches, wins, service points, first serves, first and second wins,
            # aces, double faults, return points, return wins, break saves/faced.
            line = [
                1,
                1 - i,
                num(p + "svpt"),
                num(p + "1stIn"),
                num(p + "1stWon"),
                num(p + "2ndWon"),
                num(p + "ace"),
                num(p + "df"),
                num(q + "svpt"),
                num(q + "svpt") - num(q + "1stWon") - num(q + "2ndWon"),
                num(p + "bpSaved"),
                num(p + "bpFaced"),
            ]
            if line[4] + line[5] > line[2] or not 0 <= line[9] <= line[8]:
                continue
            if day < str(year) + "1001":
                age_now = float(row[("loser" if i else "winner") + "_age"] or 0)
                buckets = ["base", "years" + str(min(8, season - first[name] // 10000))]
                if age_now:
                    buckets.append("age" + str(int(age_now // 3)))
                if height.get(name):
                    buckets.append("cm" + str(height[name] // 5))
                for bucket in buckets:
                    priors[bucket][0] += line[4] + line[5]
                    priors[bucket][1] += line[2]
            for key in ["all", row["surface"]]:
                if not key:
                    continue
                prev = profiles[name][key]
                profiles[name][key] = [a + b for a, b in zip(prev, line)]
    write(cache / (tour + "-holdout.json"), validation)
    write(cache / (tour + "-train.json"), frozen or {})
    write(cache / (tour + "-rates.json"), match_rates)
    write(cache / (tour + "-all-matches.json"), all_matches)
    print(tour, dict(counts))
    baseline = priors["base"][0] / priors["base"][1]
    write(
        root / ("packages/model/" + tour.lower() + "-serve.json"),
        {
            key: round((a + 5000 * baseline) / (b + 5000), 6)
            for key, (a, b) in priors.items()
        },
    )
    write(cache / (tour + "-counts.json"), counts)
    active = snapshot()
    pairs = {}
    for (a, b), rows in h2h.items():
        if a in active and b in active:
            pairs[a + "|" + b] = [
                [date, int(winner == b), court[0:1]] for date, winner, court in rows
            ]
    write(
        root / ("packages/model/" + tour.lower() + "-pairs.json"),
        {"pairs": json.dumps(pairs, separators=(",", ":"))},
    )
    return active


def nba_history():
    # Bulk releases avoid thousands of scoreboard calls. Only model weights ship.
    fields = [
        "team_score",
        "assists",
        "total_rebounds",
        "three_point_field_goals_made",
        "three_point_field_goals_attempted",
        "field_goals_made",
        "field_goals_attempted",
        "free_throws_attempted",
        "blocks",
        "steals",
        "offensive_rebounds",
        "defensive_rebounds",
        "total_turnovers",
        "fouls",
        "points_in_paint",
        "fast_break_points",
    ]
    games = {}
    for season in range(2016, year + 1):
        name = f"team_box_{season}.csv"
        src = get(
            name,
            "https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_team_boxscores/"
            + name,
        )
        with src.open(encoding="utf-8-sig") as f:
            for r in csv.DictReader(f):
                if r["season_type"] != "2" or r["game_date"] < "2016-01-01":
                    continue
                at = (
                    dt.datetime.fromisoformat(r["game_date_time"])
                    .astimezone(dt.timezone.utc)
                    .isoformat()
                )
                values = [
                    int(float(r[k])) if r.get(k) not in ("", None, "NA") else None
                    for k in fields
                ]
                if None in values[:8]:
                    continue
                game = games.setdefault(r["game_id"], [at, None, None])
                game[1 if r["team_home_away"] == "home" else 2] = [
                    r["team_id"],
                    *values,
                ]
    valid = {k: v for k, v in games.items() if all(v)}
    print("NBA", len(valid))
    write(cache / "nba-history.json", valid)


def nba():
    games = {}
    teams = {}
    logos = {}
    for date in (today - dt.timedelta(days=i) for i in range(1, 340)):
        if date.month == 4 and date.day > 12:
            continue
        key = date.strftime("%Y%m%d")
        if not (date.month >= 10 or date.month <= 4) or (
            date.month == 10 and date.day < 19
        ):
            continue
        source = get(
            key + (".json" if (today - date).days < 2 else ""),
            "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates="
            + key,
        )
        for event in json.load(source.open())["events"]:
            c = event["competitions"][0]
            if event["season"]["type"] != 2 or not c["status"]["type"]["completed"]:
                continue
            lines = []
            for side in sorted(c["competitors"], key=lambda s: s["homeAway"] != "home"):
                teams[side["id"]] = side["team"]["displayName"]
                if side["team"].get("logo"):
                    logos[side["id"]] = side["team"]["logo"]
                stats = {
                    s["abbreviation"]: s["displayValue"]
                    for s in side["statistics"]
                    if not s["name"].startswith("avg")
                }
                keys = ["AST", "REB", "3PM", "3PA", "FGM", "FGA", "FTA"]
                if not all(k in stats for k in keys):
                    break
                lines.append(
                    [
                        side["id"],
                        int(side["score"]),
                        *[int(float(stats[k])) for k in keys],
                        *[int(x["value"]) for x in side["linescores"][:4]],
                    ]
                )
            if len(lines) == 2 and all(len(x) == 13 for x in lines):
                games[event["id"]] = [event["date"], *lines]
    return {"teams": teams, "logos": logos, "games": games}


if __name__ == "__main__":
    nba_history()
    # Load the bulk-processed NBA history instead of calling nba() which
    # only fetches recent games from ESPN and overwrites the bulk data.
    nba_history_path = cache / "nba-history.json"
    if nba_history_path.exists():
        nba_data = json.loads(nba_history_path.read_text())
        # Convert nba-history format [at, [team_id, score, ast, reb, 3pm, 3pa,
        # fgm, fga, fta, blocks, steals, oreb, dreb, tov, fouls, paint, fb]]
        # to evaluator format [at, [team_id, score, ast, reb, 3pm, 3pa, fgm,
        # fga, fta, q1, q2, q3, q4]]
        teams = {}
        games = {}
        for game_id, (at, home, away) in nba_data.items():
            # home/away: [team_id, score, ast, reb, 3pm, 3pa, fgm, fga, fta,
            #             blocks, steals, oreb, dreb, tov, fouls, paint, fb]
            # Convert to: [team_id, score, ast, reb, 3pm, 3pa, fgm, fga, fta,
            #              q1, q2, q3, q4]
            # We don't have quarter scores in bulk data, use zeros
            def convert(side):
                return [
                    side[0],  # team_id
                    side[1],  # score
                    side[2],  # ast
                    side[3],  # reb
                    side[4],  # 3pm
                    side[5],  # 3pa
                    side[6],  # fgm
                    side[7],  # fga
                    side[8],  # fta
                    0, 0, 0, 0,  # quarters (not available in bulk data)
                ]
            games[game_id] = [at, convert(home), convert(away)]
    else:
        nba_data = nba()
        teams = nba_data.get("teams", {})
        games = nba_data.get("games", {})
    bundle = {
        "asOf": today.isoformat(),
        "year": year,
        "NBA": {"teams": teams, "logos": {}, "games": games},
        "ATP": tennis("ATP"),
        "WTA": tennis("WTA"),
    }
    rates = {
        tour: json.loads((cache / (tour + "-rates.json")).read_text())
        for tour in ("ATP", "WTA")
    }
    # Keep TypeScript from generating thousands of literal object types.
    write(
        root / "packages/model/tennis-reports.json",
        {"rates": json.dumps(rates, separators=(",", ":"))},
    )
    # Also store all match data for evaluation
    all_matches_data = {
        "ATP": json.loads((cache / "ATP-all-matches.json").read_text()) if (cache / "ATP-all-matches.json").exists() else [],
        "WTA": json.loads((cache / "WTA-all-matches.json").read_text()) if (cache / "WTA-all-matches.json").exists() else [],
    }
    write(root / "packages/model/court-matches.json", all_matches_data)
    print(
        len(bundle["NBA"]["games"]),
        len(bundle["ATP"]),
        len(bundle["WTA"]),
        len(all_matches_data["ATP"]),
        len(all_matches_data["WTA"]),
    )
    write(root / "packages/model/court-data.json", bundle)
