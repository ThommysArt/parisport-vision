"""Populate a private cache for the optional, offline component experiment."""

import argparse
import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path
from urllib.request import urlopen


def sources():
    base = "https://github.com/peteowen1/pannadata/releases/download/opta-latest/"
    for key in ("fixtures", "player_stats"):
        yield base + f"opta_{key}.parquet"
    base = "https://raw.githubusercontent.com/NocturneBear/NBA-Data-2010-2024/main/"
    for part in range(1, 4):
        yield base + f"regular_season_box_scores_2010_2024_part_{part}.csv"
    base = "https://raw.githubusercontent.com/JeffSackmann/tennis_MatchChartingProject/master/"
    for tour in ("m", "w"):
        for key in ("Overview", "ReturnOutcomes"):
            yield base + f"charting-{tour}-stats-{key}.csv"
    for year in (2014, 2015):
        for suffix in ("", "_wta"):
            yield f"https://stats.tennismylife.org/data/{year}{suffix}.csv"


def fetch(folder, url):
    path = folder / url.split("/")[-1]
    if not path.exists():
        with tempfile.NamedTemporaryFile(dir=folder, delete=False) as tmp:
            name = Path(tmp.name)
            try:
                with urlopen(url, timeout=120) as body:
                    shutil.copyfileobj(body, tmp)
                tmp.flush()
                if not tmp.tell():
                    raise ValueError(f"Empty download from {url}")
                os.replace(name, path)
            finally:
                name.unlink(missing_ok=True)
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    args.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    print(json.dumps({url: fetch(args.folder, url) for url in sources()}, indent=2))
