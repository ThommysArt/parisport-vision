"""Cross-border club matches and men's international results since 2016."""

import csv, json
from datetime import date
from pathlib import Path
from archive import CLUB, MORE_CLUB, NATIONS
from download import RAW


def worldwide(today):
    ids = json.loads(Path("packages/model/team-ids.json").read_text())
    matches = {"INT": [], "CLUB": []}
    seen = set()

    def add(code, when, h, a, x, y, neutral):
        if not ("2016-01-01" <= when < str(today)) or not x or not y or h == a:
            return
        key = (code, when, h, a)
        if key in seen:
            return
        seen.add(key)
        day = (date.fromisoformat(when) - date(1970, 1, 1)).days
        matches[code].append([day, h, a, int(x), int(y), -1, -1, -1, -1, int(neutral)])

    aliases = json.loads(Path("packages/model/countries.json").read_text())
    covered = set()
    for slug in CLUB + MORE_CLUB + NATIONS:
        national = slug in NATIONS
        for path in sorted((RAW / "global" / slug).glob("*.json")):
            for e in json.loads(path.read_bytes())["events"]:
                status = e["status"]["type"]
                if not status["completed"]:
                    continue
                c = e["competitions"][0]
                h, a = sorted(c["competitors"], key=lambda t: t["homeAway"] != "home")

                def name(t):
                    display = t["team"]["displayName"]
                    return (
                        aliases.get(display, display)
                        if national
                        else ids.get(t["id"], display)
                    )

                when = e["date"][:10]
                if national:
                    covered.add(
                        (
                            date.fromisoformat(when).toordinal(),
                            tuple(sorted([name(h), name(a)])),
                        )
                    )
                if status["name"] != "STATUS_FULL_TIME":
                    continue
                add(
                    "INT" if national else "CLUB",
                    when,
                    name(h),
                    name(a),
                    h["score"],
                    a["score"],
                    c.get("neutralSite", False),
                )
    with (RAW / "global/results.csv").open() as f:
        for r in csv.DictReader(f):
            if r["home_score"] in ("NA", "") or r["date"] < "2016-01-01":
                continue
            pair = tuple(sorted([r["home_team"], r["away_team"]]))
            if any(
                (date.fromisoformat(r["date"]).toordinal() + offset, pair) in covered
                for offset in (-1, 0, 1)
            ):
                continue
            add(
                "INT",
                r["date"],
                r["home_team"],
                r["away_team"],
                r["home_score"],
                r["away_score"],
                r["neutral"] == "TRUE",
            )
    for k in matches:
        matches[k].sort()
        print(k, len(matches[k]), len(set(t for row in matches[k] for t in row[1:3])))
    return matches


if __name__ == "__main__":
    worldwide(date.today())
