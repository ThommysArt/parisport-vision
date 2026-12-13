"""Reproduce the tracked snapshot with the matching private raw data cache."""

import json
from hashlib import sha256
from pathlib import Path
from datetime import date

from download import RAW, sources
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
print("Source hashes, model weights, fixtures and evaluation reproduced.")
