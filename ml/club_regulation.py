"""Recover 90-minute outcomes for the optional knockout replay only."""

import json
import sys
from datetime import date
from pathlib import Path

from archive import CLUB, MORE_CLUB
from download import RAW


def regulation_outcome(competition, home, away, previous):
    # A standalone game must be tied at 90 minutes to go beyond regulation.
    # In a second leg it is the aggregate, not today's score, that must tie.
    # Check the earlier reversed score against both reported aggregate goals.
    if competition.get("leg", {}).get("value") == 2:
        if len(previous) != 1:
            raise ValueError("Missing or ambiguous first leg")
        x, y = previous[0]
        if (home.get("aggregateScore") != int(home["score"]) + y or
                away.get("aggregateScore") != int(away["score"]) + x):
            raise ValueError("Aggregate does not match the first leg")
        return 0 if x > y else 2 if y > x else 1
    if (previous or competition.get("series") or competition.get("leg") or
            any(s.get("aggregateScore") is not None for s in (home, away))):
        raise ValueError("Unverified knockout format")
    return 1


def additional_games():
    pack = json.loads(Path("packages/model/snapshot.json").read_text())
    archive = json.loads(pack["world"])["CLUB"]
    names = json.loads(Path("packages/model/team-ids.json").read_text())
    seen = {(d, h, a) for d, h, a, *_ in archive}
    found = {}
    for slug in CLUB + MORE_CLUB:
        for path in sorted((RAW / "global" / slug).glob("*.json")):
            for event in json.loads(path.read_bytes())["events"]:
                status = event["status"]["type"]
                when = event["date"][:10]
                if not "2025-08-01" <= when < pack["asOf"] or not status["completed"]:
                    continue
                if status["name"] not in {"STATUS_FINAL_AET", "STATUS_FINAL_PEN"}:
                    continue
                c = event["competitions"][0]
                sides = {s["homeAway"]: s for s in c["competitors"]}
                h, a = sides["home"], sides["away"]
                home, away = [
                    names.get(s["id"], s["team"]["displayName"]) for s in (h, a)
                ]
                day = (date.fromisoformat(when) - date(1970, 1, 1)).days
                key = day, home, away
                if key in seen or home == away:
                    raise ValueError("Overlapping knockout fixture")
                previous = [
                    (x, y) for d, left, right, x, y, *_ in archive
                    if 0 < day - d < 40 and (left, right) == (away, home)
                ]
                outcome = regulation_outcome(c, h, a, previous)
                row = dict(day=day, home=home, away=away,
                           neutral=bool(c.get("neutralSite")), outcome=outcome)
                if found.setdefault(key, row) != row:
                    raise ValueError("Inconsistent regulation labels")
    if not found:
        raise ValueError("No knockout games found in the global archive")
    return [found[key] for key in sorted(found)]


if __name__ == "__main__":
    json.dump(additional_games(), sys.stdout)
