"""Reproduce the tracked snapshot with the matching private raw data cache."""

import json
from hashlib import sha256
from urllib.parse import parse_qs, urlparse
from trees import models
from pathlib import Path
from datetime import date

from download import RAW, sources
from archive import tasks, ESPN
from train import build
from feeds import events, context_sources

snapshot = json.loads(Path("packages/model/snapshot.json").read_text())
hashes = json.loads(Path("ml/sources.json").read_text())
today = date.fromisoformat(snapshot["asOf"])
for path, url in [*sources(), *context_sources(today), *events(today)]:
    if url not in hashes and path.startswith("events/"):
        continue
    if sha256((RAW / path).read_bytes()).hexdigest() != hashes[url]:
        raise ValueError(f"Different source file: {path}")
archive = json.loads(Path("ml/archive-sources.json").read_text())
for path, url in tasks(today):
    if url in archive and sha256((RAW / path).read_bytes()).hexdigest() != archive[url]:
        raise ValueError(f"Different historical source: {path}")
for url, expected in json.loads(Path("ml/profile-sources.json").read_text()).items():
    path = (
        "events/" + url.split("event=")[-1] + ".json"
        if url.startswith(ESPN)
        else "global/players.zip"
    )
    if sha256((RAW / path).read_bytes()).hexdigest() != expected:
        raise ValueError(f"Different scouting source: {path}")
for kind in ("roster", "venue", "news"):
    for url, expected in json.loads(
        Path(f"ml/{kind}-sources.json").read_text()
    ).items():
        source = urlparse(url)
        slug, name = source.path.split("/")[-2:]
        query = parse_qs(source.query)
        if name == "summary":
            path = f"events/{query['event'][0]}.json"
        elif name == "scoreboard":
            path = f"global/{slug}/{query['dates'][0]}.json"
        elif name == "news":
            path = f"press/{slug}.json"
        else:
            path = {
                "cities15000.zip": "global/cities.zip",
                "countryInfo.txt": "global/countries.txt",
            }[name]
        if sha256((RAW / path).read_bytes()).hexdigest() != expected:
            raise ValueError(f"Different {kind} source: {path}")
actual = build(today, intervals=True)


def compare(expected, received):
    if isinstance(expected, dict):
        return expected.keys() == received.keys() and all(
            compare(value, received[k]) for k, value in expected.items()
        )
    if isinstance(expected, list):
        return len(expected) == len(received) and all(
            compare(x, y) for x, y in zip(expected, received)
        )
    if isinstance(expected, float):
        return abs(expected - received) < 1e-8
    return expected == received


if not compare(snapshot, actual):
    raise ValueError("Snapshot differs from retraining")
for day, path, forest in models():
    if not compare(json.loads(Path(path).read_text()), forest):
        raise ValueError(f"Tree weights differ for {day}")
print("Source hashes, model weights, fixtures and evaluation reproduced.")
