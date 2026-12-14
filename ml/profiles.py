"""Compress player histories and recent ESPN summaries into an offline scouting pack."""

from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path
import csv, io, zipfile, json, unicodedata, re
from hashlib import sha256
from download import RAW
from archive import fetch

URL = "https://www.kaggle.com/api/v1/datasets/download/davidcariboo/player-scores"


def norm(name):
    return re.sub("[^a-z]", "", unicodedata.normalize("NFD", name.lower()))


def history(today):
    path = "global/players.zip"
    source = fetch((path, URL))
    z = zipfile.ZipFile(RAW / path)

    def rows(name):
        return csv.DictReader(io.TextIOWrapper(z.open(name + ".csv"), encoding="utf8"))

    managers = defaultdict(list)
    ids = json.loads(Path("packages/model/club-ids.json").read_text())
    ids.update(
        dict(
            zip(
                "11 1148 1237 148 281 289 29 31 379 399 405 543 631 703 762 873 931 985 989 1132 677 641 1003 1010 1031 180".split(),
                "Arsenal|Brentford|Brighton|Tottenham|Man City|Sunderland|Everton|Liverpool|West Ham|Leeds|Aston Villa|Wolves|Chelsea|Nott'm Forest|Newcastle|Crystal Palace|Fulham|Man United|Bournemouth|Burnley|Ipswich|Middlesbrough|Leicester|Watford|Luton|Southampton".split(
                    "|"
                ),
            )
        )
    )
    appearances = defaultdict(lambda: [0, 0, 0, 0])
    names = defaultdict(set)
    for r in rows("games"):
        if "2016-01-01" <= r["date"] < str(today):
            for side in ["home_club_", "away_club_"]:
                team = ids.get(r[side + "id"])
                if team and r[side + "manager_name"]:
                    managers[team].append(
                        (r["date"], r[side + "manager_name"], r[side + "formation"])
                    )
    n = 0
    for r in rows("appearances"):
        if not "2016-01-01" <= r["date"] < str(today):
            continue
        n += 1
        names[norm(r["player_name"])].add(r["player_id"])
        a = appearances[r["player_id"]]
        a[0] += 1
        for i, k in enumerate(["goals", "assists", "minutes_played"], 1):
            a[i] += int(r[k] or 0)
    return (
        {k: appearances[next(iter(v))] for k, v in names.items() if k and len(v) == 1},
        managers,
        n,
        source,
    )


def build(today):
    career, managers, n, source = history(today)
    ids = json.loads(Path("packages/model/team-ids.json").read_text())
    countries = json.loads(Path("packages/model/countries.json").read_text())
    games = defaultdict(list)
    count = 0
    hashes = dict([source])
    for f in sorted((RAW / "events").glob("*.json")):
        raw = f.read_bytes()
        data = json.loads(raw)
        c = data["header"]["competitions"][0]
        d = c["date"][:10]
        if (
            not str(today - timedelta(days=155)) <= d < str(today)
            or not c["status"]["type"]["completed"]
        ):
            continue
        rosters = data.get("rosters", [])
        if len(rosters) != 2 or any(
            sum(bool(p.get("starter")) for p in t.get("roster", [])) != 11
            for t in rosters
        ):
            continue
        hashes[
            "https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event="
            + f.stem
        ] = sha256(raw).hexdigest()
        count += 1
        sub = {}
        for e in data.get("keyEvents", []):
            if e["type"]["type"] == "substitution":
                for p in e.get("participants", []):
                    sub[p["athlete"]["id"]] = min(90, round(e["clock"]["value"] / 60))
        for t in rosters:
            tid = t["team"]["id"]
            display = t["team"]["displayName"]
            team = ids.get(tid, countries.get(display, display))
            box = next(
                (x for x in data["boxscore"]["teams"] if x["team"]["id"] == tid), {}
            )
            stats = {
                x["name"]: float(x["displayValue"].strip("%"))
                for x in box.get("statistics", [])
                if x["displayValue"].strip("%").replace(".", "").isdigit()
            }
            ps = []
            for p in t["roster"]:
                if not p.get("starter") and not p.get("subbedIn"):
                    continue
                a = p["athlete"]
                mins = (
                    sub.get(a["id"], 90) if p["starter"] else 90 - sub.get(a["id"], 90)
                )
                s = {k["name"]: k["value"] for k in p.get("stats", [])}
                ps.append(
                    (
                        a["id"],
                        a["displayName"],
                        p.get("position", {}).get("abbreviation", "SUB"),
                        p["starter"],
                        mins,
                        s.get("totalGoals", 0),
                        s.get("goalAssists", 0),
                        s.get("totalShots", 0),
                    )
                )
            games[team].append((d, t.get("formation", ""), stats, ps))
    teams = {}
    for team, matches in games.items():
        matches.sort(key=lambda g: g[0])
        pool = {}
        starts = []
        for i, (d, form, stats, ps) in enumerate(matches):
            starts.append({p[0] for p in ps if p[3]})
            for pid, name, pos, start, mins, g, a, shots in ps:
                p = pool.setdefault(
                    pid,
                    dict(
                        name=name,
                        position="SUB",
                        starts=0,
                        games=0,
                        minutes=0,
                        goals=0,
                        assists=0,
                        shots=0,
                        load=0,
                        weight=0,
                    ),
                )
                p["last"] = d
                if start:
                    p["position"] = pos
                p["starts"] += int(start)
                p["weight"] += int(start) * 0.8 ** (len(matches) - 1 - i)
                p["games"] += 1
                p["minutes"] += mins
                p["goals"] += g
                p["assists"] += a
                p["shots"] += shots
                if d >= str(today - timedelta(days=14)):
                    p["load"] += mins

        def avg(k):
            vals = [m[2][k] for m in matches if k in m[2]]
            return round(sum(vals) / len(vals), 2) if vals else None

        roster = []
        for pid, p in pool.items():
            p["chance"] = round(
                (p.pop("weight") + 0.18)
                / (sum(0.8**i for i in range(len(matches))) + 0.5),
                3,
            )
            if p["last"] < str(today - timedelta(days=55)):
                continue
            if p["starts"] >= 3:
                links = Counter(q for xi in starts if pid in xi for q in xi if q != pid)
                p["links"] = [
                    pool[q]["name"]
                    for q, count in sorted(links.items(), key=lambda x: (-x[1], x[0]))[
                        :2
                    ]
                    if count >= 3
                ]
            hist = career.get(norm(p["name"]))
            if hist:
                p["career"] = hist
            roster.append(p)
        changes = [11 - len(a & b) for a, b in zip(starts, starts[1:])]
        mgr = sorted(managers[team], reverse=True)
        coach = None
        if mgr:
            last, name, _ = mgr[0]
            coach = dict(
                name=name,
                date=last,
                changes=sum(a[1] != b[1] for a, b in zip(mgr[:20], mgr[1:21])),
            )
        teams[team] = dict(
            last=matches[-1][0],
            matches=len(matches),
            coach=coach,
            rotation=round(sum(changes) / len(changes), 1) if changes else None,
            formation=matches[-1][1],
            possession=avg("possessionPct"),
            crosses=avg("totalCrosses"),
            direct=avg("totalLongBalls"),
            corners=avg("wonCorners"),
            saves=avg("saves"),
            shots=avg("totalShots"),
            roster=sorted(roster, key=lambda p: -p["chance"])[:26],
        )
    pack = dict(asOf=str(today), appearances=n, summaries=count, teams=teams)
    print(n, count, len(teams), sum(len(t["roster"]) for t in teams.values()))
    Path("packages/model/scouting.json").write_text(
        json.dumps(
            dict(pack=json.dumps(pack, ensure_ascii=False, separators=(",", ":"))),
            ensure_ascii=False,
        )
        + "\n"
    )
    Path("ml/profile-sources.json").write_text(json.dumps(hashes, indent=2) + "\n")


if __name__ == "__main__":
    import os
    from datetime import datetime, timezone

    build(date.fromisoformat(os.environ.get("RELEASE_DAY", str(datetime.now(timezone.utc).date()))))
