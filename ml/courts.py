"""Generate compact court model inputs. Raw research data stays in the local cache."""
import csv
import datetime as dt
import json
import os
import pathlib
import time
import urllib.request
from collections import defaultdict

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
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n")


def tennis(tour):
    file = str(year) + ("_wta" if tour == "WTA" else "") + ".csv"
    data = get(today.isoformat() + file, "https://stats.tennismylife.org/data/" + file)
    profiles = defaultdict(lambda: defaultdict(lambda: [0] * 12))
    ratings = defaultdict(lambda: 1500.)
    validation = []
    frozen = None
    for row in sorted(csv.DictReader(data.open(encoding="utf-8-sig")), key=lambda r: (r["tourney_date"], int(r["match_num"] or 0))):
        day = row["tourney_date"]
        if day >= today.strftime("%Y%m%d") or not row["w_svpt"] or not row["l_svpt"]:
            continue
        def num(key):
            return int(float(row[key] or 0))
        if min(num("w_svpt"), num("l_svpt")) < 12:
            continue
        names = [row[k + "_name"] for k in ("winner", "loser")]
        if day >= str(year) + "1001":
            if frozen is None:
                frozen = {name:dict(v) for name,v in profiles.items() if v["all"][0]>=3}
            validation.append([names, row["surface"], num("best_of"), row["score"], row["tourney_name"], row["round"], day])
        # No later opponent ratings enter this update. Do not treat retirements as form.
        if not any(k in row["score"] for k in ("RET", "W/O", "DEF")):
            delta = 24 / (1 + 10 ** ((ratings[names[0]]-ratings[names[1]])/400))
            ratings[names[0]] += delta
            ratings[names[1]] -= delta
        for i, name in enumerate(names):
            profiles[name]["rating"] = [round(ratings[name])]
            p, q = ("w_", "l_") if not i else ("l_", "w_")
            # Matches, wins, service points, first serves, first and second wins,
            # aces, double faults, return points, return wins, break saves/faced.
            line = [1, 1-i, num(p+"svpt"), num(p+"1stIn"), num(p+"1stWon"),
                    num(p+"2ndWon"), num(p+"ace"), num(p+"df"), num(q+"svpt"),
                    num(q+"svpt")-num(q+"1stWon")-num(q+"2ndWon"), num(p+"bpSaved"), num(p+"bpFaced")]
            if line[4]+line[5] > line[2] or not 0 <= line[9] <= line[8]:
                continue
            for key in ["all", row["surface"]]:
                if not key:
                    continue
                prev = profiles[name][key]
                profiles[name][key] = [a+b for a,b in zip(prev,line)]
    write(cache / (tour + "-holdout.json"), validation)
    write(cache / (tour + "-train.json"), frozen or {})
    return {name: v for name,v in profiles.items() if v["all"][0] >= 3}


def nba():
    games = {}
    teams = {}
    logos = {}
    for date in (today - dt.timedelta(days=i) for i in range(1, 340)):
        if date.month == 4 and date.day > 12:
            continue
        key = date.strftime("%Y%m%d")
        if not (date.month >= 10 or date.month <= 4) or (date.month == 10 and date.day < 19):
            continue
        source = get(key + (".json" if (today-date).days < 2 else ""), "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates="+key)
        for event in json.load(source.open())["events"]:
            c = event["competitions"][0]
            if event["season"]["type"] != 2 or not c["status"]["type"]["completed"]:
                continue
            lines = []
            for side in sorted(c["competitors"], key=lambda s:s["homeAway"] != "home"):
                teams[side["id"]] = side["team"]["displayName"]
                if side["team"].get("logo"):
                    logos[side["id"]] = side["team"]["logo"]
                stats = {s["abbreviation"]:s["displayValue"] for s in side["statistics"] if not s["name"].startswith("avg")}
                keys = ["AST","REB","3PM","3PA","FGM","FGA","FTA"]
                if not all(k in stats for k in keys):
                    break
                lines.append([side["id"], int(side["score"]), *[int(float(stats[k])) for k in keys],
                              *[int(x["value"]) for x in side["linescores"][:4]]])
            if len(lines) == 2 and all(len(x)==13 for x in lines):
                games[event["id"]] = [event["date"], *lines]
    return {"teams":teams,"logos":logos,"games":games}


if __name__ == "__main__":
    bundle = {"asOf":today.isoformat(), "year":year, "NBA":nba(), "ATP":tennis("ATP"), "WTA":tennis("WTA")}
    print(len(bundle["NBA"]["games"]), len(bundle["ATP"]), len(bundle["WTA"]))
    write(root / "packages/model/court-data.json", bundle)
