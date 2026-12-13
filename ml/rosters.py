"""Incrementally collect completed match summaries for recent player form."""

from archive import ESPN, RAW, fetch, CLUB, NATIONS, MORE_CLUB
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import json
from pathlib import Path
import time


def summary(key):
    path = "events/" + key + ".json"
    if not (RAW / path).exists():
        time.sleep(0.35)
    return fetch((path, ESPN + "all/summary?event=" + key))


def collect(today):
    sources = {}
    slugs = [
        "eng.1",
        "eng.2",
        "esp.1",
        "ger.1",
        "ita.1",
        "fra.1",
        "por.1",
        "ned.1",
        "bel.1",
        "tur.1",
        "sco.1",
        *CLUB,
    ]
    months = [
        f"{y}{m:02}"
        for y in range(today.year - 1, today.year + 1)
        for m in range(1, 13)
        if 0 <= (today.year - y) * 12 + today.month - m < 5
    ]
    ids = set()
    for slug in slugs:
        for month in months:
            path = f"global/{slug}/{month}.json"
            result = fetch(
                (path, ESPN + slug + "/scoreboard?dates=" + month + "&limit=250"),
                refresh=slug not in CLUB and month == today.strftime("%Y%m"),
            )
            if not result:
                continue
            sources.update([result])
            for event in json.loads((RAW / path).read_bytes())["events"]:
                if event["status"]["type"]["completed"] and event["date"][:10] < str(
                    today
                ):
                    ids.add(event["id"])
    for slug in NATIONS + MORE_CLUB:
        for year in {m[:4] for m in months}:
            path = RAW / f"global/{slug}/{year}.json"
            if path.exists():
                for e in json.loads(path.read_bytes())["events"]:
                    if (
                        e["status"]["type"]["completed"]
                        and e["date"][:10] < str(today)
                        and e["date"][:7].replace("-", "") in months
                    ):
                        ids.add(e["id"])
    print("Summaries", len(ids), flush=True)
    with ThreadPoolExecutor(3) as pool:
        sources.update(r for r in pool.map(summary, sorted(ids, reverse=True)) if r)
    Path("ml/roster-sources.json").write_text(json.dumps(sources, indent=2) + "\n")


if __name__ == "__main__":
    collect(date.today())
