"""Public historical sources. Resume completed months and keep an input manifest."""

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from hashlib import sha256
from pathlib import Path
import subprocess
from download import RAW, LEAGUES, BASE

CLUB = [
    "uefa.champions",
    "uefa.europa",
    "uefa.europa.conf",
    "fifa.cwc",
    "conmebol.libertadores",
    "conmebol.sudamericana",
]
MORE_CLUB = [
    "concacaf.champions",
    "afc.champions",
    "caf.champions",
    "uefa.super_cup",
    "fifa.intercontinental_cup",
]
NATIONS = [
    "uefa.euroq",
    "fifa.world",
    "fifa.friendly",
    "uefa.euro",
    "uefa.nations",
    "conmebol.america",
    "caf.nations",
    "afc.asian.cup",
    "concacaf.gold",
    "concacaf.nations.league",
    "fifa.worldq.uefa",
    "fifa.worldq.conmebol",
    "fifa.worldq.concacaf",
    "fifa.worldq.afc",
    "fifa.worldq.caf",
    "fifa.worldq.ofc",
]
ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer/"


def fetch(item, refresh=False):
    path, url = item
    p = RAW / path
    p.parent.mkdir(parents=True, exist_ok=True)
    if refresh or not p.exists():
        r = subprocess.run(
            ["curl", "-fsSL", "--compressed", "--retry", "1", "--max-time", "35", url],
            capture_output=True,
        )
        if r.returncode:
            print("Missing", path, flush=True)
            return (url, sha256(p.read_bytes()).hexdigest()) if p.exists() else None
        if path.endswith(".json") and not (
            {"events", "header"} & json.loads(r.stdout).keys()
        ):
            return
        if path.endswith(".csv") and b"," not in r.stdout[:200]:
            return
        tmp = p.with_suffix(p.suffix + ".tmp")
        tmp.write_bytes(r.stdout)
        tmp.replace(p)
    return url, sha256(p.read_bytes()).hexdigest()


def tasks(today):
    for year in range(15, 21):
        for league in LEAGUES:
            path = f"{year}{year + 1}/{league}.csv"
            yield path, BASE + "mmz4281/" + path
    yield (
        "global/results.csv",
        "https://raw.githubusercontent.com/martj42/international_results/master/results.csv",
    )
    for slug in NATIONS + MORE_CLUB:
        for year in range(2016, today.year + 1):
            yield (
                f"global/{slug}/{year}.json",
                ESPN + slug + "/scoreboard?dates=" + str(year) + "&limit=1000",
            )
    for slug in NATIONS:
        yield f"global/{slug}.json", ESPN + slug + "/scoreboard"
    for slug in CLUB:
        for year in range(2021 if slug == "uefa.europa.conf" else 2016, today.year + 1):
            for m in range(1, 13):
                if date(year, m, 1) > today:
                    break
                key = f"{year}{m:02}"
                yield (
                    f"global/{slug}/{key}.json",
                    ESPN + slug + "/scoreboard?dates=" + key + "&limit=250",
                )


def update(item):
    path, _ = item
    cycle = Path(path).stem
    current = date.today().strftime("%Y%m")
    return fetch(
        item,
        path == "global/results.csv"
        or (path.startswith("global/") and cycle in (current, current[:4])),
    )


if __name__ == "__main__":
    with ThreadPoolExecutor(4) as pool:
        manifest = dict(r for r in pool.map(update, tasks(date.today())) if r)
    Path("ml/archive-sources.json").write_text(json.dumps(manifest, indent=2) + "\n")
