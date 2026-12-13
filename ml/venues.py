"""Resolve venue cities locally. Keep only the points referenced by our feeds."""

from collections import Counter, defaultdict
from pathlib import Path
import json, zipfile
from archive import fetch, RAW


def build():
    source = {}
    for path, name in [
        ("global/cities.zip", "cities15000.zip"),
        ("global/countries.txt", "countryInfo.txt"),
    ]:
        source.update(
            [fetch((path, "https://download.geonames.org/export/dump/" + name))]
        )
    countries = {
        x.split("\t")[4]: x.split("\t")[0]
        for x in (RAW / "global/countries.txt").read_text().splitlines()
        if x and not x.startswith("#")
    }
    countries.update(
        dict(England="GB", Scotland="GB", Wales="GB", Türkiye="TR", USA="US")
    )
    places = defaultdict(set)
    cities = zipfile.ZipFile(RAW / "global/cities.zip").open("cities15000.txt")
    for line in cities:
        fields = line.decode().split("\t")
        for label in fields[1:3] + fields[3].split(","):
            if label:
                places[(fields[8], label.casefold())].add(
                    (round(float(fields[4]), 3), round(float(fields[5]), 3))
                )
    venues = {}
    home = defaultdict(Counter)
    for path in sorted(
        [*(RAW / "days").glob("*.json"), *(RAW / "global").glob("*/*.json")]
    ):
        for event in json.loads(path.read_bytes()).get("events", []):
            c = event["competitions"][0]
            venue = c.get("venue", {})
            addr = venue.get("address", {})
            city = addr.get("city", "").split(",")[0]
            match = places[(countries.get(addr.get("country")), city.casefold())]
            if len(match) != 1 or not venue.get("id"):
                continue
            vid = venue["id"]
            venues[vid] = [city, *next(iter(match))]
            if (
                not c.get("neutralSite")
                and event["status"]["type"]["completed"]
                and event["date"][:10] >= "2025-01-01"
            ):
                for team in c["competitors"]:
                    if team["homeAway"] == "home":
                        home[team["id"]][vid] += 1
    bases = {
        k: c.most_common()[0][0] for k, c in home.items() if c.most_common()[0][1] >= 3
    }
    print(len(venues), "stadium cities,", len(bases), "team bases")
    Path("packages/model/venues.json").write_text(
        json.dumps(dict(venues=venues, bases=bases), ensure_ascii=False) + "\n"
    )
    Path("ml/venue-sources.json").write_text(json.dumps(source, indent=2) + "\n")


if __name__ == "__main__":
    build()
