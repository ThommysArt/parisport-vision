"""Populate the football replay cache. Reuses the roster importer's throttle."""

import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from archive import CLUB, ESPN, MORE_CLUB, NATIONS, RAW, fetch
from rosters import summary

LEAGUES = (
    "eng.1",
    "esp.1",
    "ger.1",
    "ita.1",
    "fra.1",
    "por.1",
    "ned.1",
    "bel.1",
    "tur.1",
    "sco.1",
    "eng.2",
)


def historical_ids():
    ids = {}
    for slug in (*LEAGUES, *CLUB, *MORE_CLUB, *NATIONS):
        start = (
            "2016-01"
            if slug == "eng.2"
            else "2024-01"
            if slug in NATIONS
            else "2025-08"
            if slug not in LEAGUES
            else "2024-08"
        )
        for path in sorted((RAW / "global" / slug).glob("*.json")):
            for e in json.loads(path.read_bytes())["events"]:
                if (
                    start <= e["date"] < "2026-08"
                    and e["status"]["type"]["name"] == "STATUS_FULL_TIME"
                ):
                    ids[e["id"]] = e["date"]
    return sorted(ids, key=ids.get, reverse=True)


def schedule(args):
    slug, month = args
    path = f"global/{slug}/{month}.json"
    return fetch((path, ESPN + slug + "/scoreboard?dates=" + month + "&limit=250"))


def backfill(season, slugs):
    """Fill earlier shot histories for leagues with appearance-only archives."""
    if not 2016 <= season <= 2023:
        raise ValueError("Expected season starting in 2016 through 2023")
    with ThreadPoolExecutor(3) as pool:
        for slug in slugs:
            months = [
                (slug, f"{season + int(m <= 6)}{m:02}")
                for m in (7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6)
            ]
            ids = {}
            for task, result in zip(months, pool.map(schedule, months), strict=True):
                if not result:
                    continue
                path = RAW / "global" / slug / (task[1] + ".json")
                for event in json.loads(path.read_bytes())["events"]:
                    if event["status"]["type"]["name"] == "STATUS_FULL_TIME":
                        ids[event["id"]] = event["date"]
            print(slug, len(ids), "summaries", flush=True)
            for i, _ in enumerate(pool.map(summary, sorted(ids, key=ids.get))):
                if i % 100 == 99:
                    print(i + 1, "processed", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--backfill", type=int, help="Earlier season starting year")
    parser.add_argument("--leagues", nargs="+", choices=LEAGUES, default=LEAGUES[5:10])
    args = parser.parse_args()
    if args.backfill:
        backfill(args.backfill, args.leagues)
        raise SystemExit
    with ThreadPoolExecutor(3) as pool:
        months = [
            f"{y}{m:02}"
            for y in range(2024, 2027)
            for m in range(1, 13)
            if "202408" <= f"{y}{m:02}" < "202608" and m != 7
        ]
        extra = [
            ("eng.2", f"{y}{m:02}")
            for y in range(2016, 2025)
            for m in range(1, 13)
            if (y, m) < (2024, 8)
        ]
        list(pool.map(schedule, extra + [(s, m) for m in months for s in LEAGUES]))
        recent = [
            url.split("=")[-1]
            for url in json.loads(Path("ml/roster-sources.json").read_text())
            if "/summary?event=" in url
        ]
        ids = list(dict.fromkeys(recent + historical_ids()))
        print(len(ids), "scheduled summaries", flush=True)
        for i, result in enumerate(pool.map(summary, ids)):
            if i % 250 == 0:
                print(i, "processed", flush=True)
