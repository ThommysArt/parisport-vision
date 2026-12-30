"""Export opening 1X2 prices from local ESPN schedules for the football replays.

Pass a private cache directory. Each event gets a separate file so interrupted
downloads can resume. Use --offline to rebuild from an existing cache only.
"""

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import date
from pathlib import Path

from archive import CLUB, MORE_CLUB, NATIONS
from download import RAW


def extract(books):
    def team(book, side):
        info = book.get(side + "TeamOdds") or {}
        ref = (info.get("team") or {}).get("$ref", "")
        line = (info.get("open") or {}).get("moneyLine") or {}
        return [ref.split("?")[0].split("/")[-1], line.get("american")]

    return [
        [
            book["provider"]["id"],
            team(book, "home"),
            team(book, "away"),
            ((book.get("open") or {}).get("draw") or {}).get("american"),
        ]
        for book in books
        if book["provider"]["id"] in {"100", "40", "58"}
    ]


def prices(cache, slug, key, offline):
    if not key.isdecimal():
        raise ValueError("Invalid event ID")
    path = cache / key
    if not path.exists():
        if offline:
            raise FileNotFoundError(path)
        time.sleep(0.3)
        url = (
            f"https://sports.core.api.espn.com/v2/sports/soccer/leagues/{slug}/"
            f"events/{key}/competitions/{key}/odds"
        )
        try:
            with urllib.request.urlopen(url, timeout=20) as response:
                books = json.load(response)["items"]
        except urllib.error.HTTPError as error:
            if error.code != 404:
                raise
            books = []
        path.write_text(json.dumps(extract(books)))
    return json.loads(path.read_text())


def export(cache, offline):
    teams = json.loads(Path("packages/model/team-ids.json").read_text())
    countries = json.loads(Path("packages/model/countries.json").read_text())

    def name(side, national):
        label = side["team"]["displayName"]
        return countries.get(label, label) if national else teams.get(side["id"], label)

    seen = {}
    for slug in CLUB + MORE_CLUB + NATIONS:
        national = slug in NATIONS
        start, stop = (
            ("2024-01-01", "2026-12-01") if national else ("2025-08-01", "2026-12-27")
        )
        for path in sorted((RAW / "global" / slug).glob("*.json")):
            for event in json.loads(path.read_bytes())["events"]:
                when = event["date"][:10]
                if not start <= when < stop or not event["status"]["type"]["completed"]:
                    continue
                game = event["competitions"][0]
                sides = {s["homeAway"]: s for s in game["competitors"]}
                home, away = sides["home"], sides["away"]

                day = (date.fromisoformat(when) - date(1970, 1, 1)).days
                key = (
                    "INT" if national else "CLUB",
                    day,
                    name(home, national),
                    name(away, national),
                )
                books = prices(cache, slug, event["id"], offline)
                lines = [
                    [provider, h[1], draw, a[1]]
                    for provider, h, a, draw in books
                    if h[0] == home["id"] and a[0] == away["id"]
                ]
                if key in seen and seen[key][0] != event["id"]:
                    raise ValueError(f"Ambiguous match {key}")
                seen[key] = (event["id"], lines)
    return [[*key, lines] for key, (_, lines) in seen.items() if lines]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--offline", action="store_true")
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    json.dump(export(args.cache, args.offline), sys.stdout)
