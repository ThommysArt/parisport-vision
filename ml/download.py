"""Refresh the source snapshot. Run from the workspace root."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

LEAGUES = dict(
    E0="Premier League",
    SP1="La Liga",
    D1="Bundesliga",
    I1="Serie A",
    F1="Ligue 1",
    P1="Liga Portugal",
    N1="Eredivisie",
    B1="Belgian Pro League",
    T1="Süper Lig",
    SC0="Scottish Premiership",
    E1="Championship",
)
SEASONS = ("2122", "2223", "2324", "2425", "2526", "2627")
CLUBS = {
    "city": ("Man City", "Manchester_City_F.C."),
    "liverpool": ("Liverpool", "Liverpool_F.C."),
    "madrid": ("Real Madrid", "Real_Madrid_CF"),
    "barca": ("Barcelona", "FC_Barcelona"),
}
RAW = Path("data/raw")
BASE = "https://www.football-data.co.uk/"


def sources():

    for year in SEASONS:
        for league in LEAGUES:
            path = f"{year}/{league}.csv"
            yield path, BASE + "mmz4281/" + path
    for slug, (_, page) in CLUBS.items():
        for year in (24, 25, 26):
            yield (
                f"players/{slug}{year}.html",
                f"https://en.wikipedia.org/wiki/20{year}%E2%80%93{year + 1}_{page}_season",
            )


def fetch(item):
    path, url = item
    target = staging / path
    target.parent.mkdir(exist_ok=True, parents=True)
    run(
        [
            "curl",
            "--compressed",
            "-fsSL",
            "--max-time",
            "60",
            "--retry",
            "2",
            url,
            "-o",
            target,
        ],
        check=True,
    )
    if path.endswith(".csv") and b"HomeTeam,AwayTeam" not in target.read_bytes()[:100]:
        raise ValueError(path)


if __name__ == "__main__":
    from datetime import datetime, timezone
    from feeds import context_sources, sample

    today = datetime.now(timezone.utc).date()
    paths = [*sources(), *context_sources(today)]
    RAW.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=RAW) as tmp, ThreadPoolExecutor(5) as pool:
        staging = Path(tmp)
        list(pool.map(fetch, paths))
        for path, _ in paths:
            (RAW / path).parent.mkdir(exist_ok=True)
            (staging / path).replace(RAW / path)

    sample(today)
