"""Optional replay input. Keep only the opening lines of eligible books.

Pipe the unpriced nba-experts.mjs --predictions output into this script.
With --pack, request the NBA test season in the local court pack instead.
With --all, request every scored event, including sparse-history games.
Use --reuse FILE to reuse the earlier sample in a larger replay.
Writes to stdout. Result files must stay outside the repository.
"""
import argparse
import json
from pathlib import Path
import random
import sys
import time
import urllib.error
import urllib.request


def opening_line(offer, side):
    team = offer.get(side + "TeamOdds") or {}
    fields = team.get("open") or {}
    team_id = (team.get("team") or {}).get("$ref", "").split("?")[0].split("/")[-1]
    return [
        team_id,
        (fields.get("moneyLine") or {}).get("american"),
        (fields.get("pointSpread") or {}).get("american"),
    ]


def sample(pack_mode, include_all):
    if pack_mode:
        pack = json.loads(Path("packages/model/court-data.json").read_text())
        start = str(pack["year"]) + "-10-01"
        return [k for k, v in pack["NBA"]["games"].items() if v[0] >= start]
    rows = json.load(sys.stdin)
    if include_all:
        return [row["id"] for row in rows if row["p"] is not None]
    games = [row["id"] for row in rows if row["p"] is not None and not row["cold"]]
    random.Random(40423).shuffle(games)
    return games[:1000]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--all", action="store_true")
    source.add_argument("--pack", action="store_true")
    parser.add_argument("--reuse", type=Path)
    args = parser.parse_args()
    prior = json.loads(args.reuse.read_text()) if args.reuse else {}
    result = {}
    for key in sample(args.pack, args.all):
        if not key.isdecimal():
            raise ValueError("Invalid game ID")
        if key in prior:
            result[key] = prior[key]
            continue
        url = (
            "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/"
            f"events/{key}/competitions/{key}/odds"
        )
        time.sleep(0.3)
        try:
            with urllib.request.urlopen(url, timeout=15) as response:
                books = json.load(response)["items"]
        except urllib.error.HTTPError as e:
            if e.code != 404:
                raise
            books = []
        result[key] = [
            [offer["provider"]["id"], opening_line(offer, "home"), opening_line(offer, "away")]
            for offer in books if offer["provider"]["id"] in {"100", "40", "58"}
        ]
    json.dump(result, sys.stdout)
