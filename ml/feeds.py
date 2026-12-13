"""Public schedules, squad information and event samples for the bundled model."""

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from subprocess import run
from download import RAW

API = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/"
IDS = set("700 740 720 730 710 715 725 3901 3946 735 3914 775 776 20296".split())


def context_sources(today):
    yield "fpl.json", "https://fantasy.premierleague.com/api/bootstrap-static/"
    for code, (slug, league) in json.loads(
        open("packages/model/competitions.json").read()
    ).items():
        for page in ("sperrenausfaelle", "verletztespieler"):
            yield (
                f"news/{code}-{page}.html",
                f"https://www.transfermarkt.com/{slug}/{page}/wettbewerb/{league}",
            )
    for i in range(-14, 21):
        day = (today + timedelta(days=i)).strftime("%Y%m%d")
        yield f"days/{day}.json", f"{API}scoreboard?dates={day}&limit=1000"


def events(today):
    for path, _ in context_sources(today):
        if not path.startswith("days/") or path[5:13] >= today.strftime("%Y%m%d"):
            continue
        for e in json.loads((RAW / path).read_bytes())["events"]:
            if e["uid"].split("~")[1][2:] in IDS and e["status"]["type"]["completed"]:
                yield f"events/{e['id']}.json", f"{API}summary?event={e['id']}"


def sample(today):
    def get(item):
        path, url = item
        dest = RAW / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.exists():
            return
        tmp = dest.with_suffix(".tmp")
        if (
            run(
                [
                    "curl",
                    "--compressed",
                    "-fsSL",
                    "--max-time",
                    "30",
                    "--retry",
                    "1",
                    url,
                    "-o",
                    tmp,
                ]
            ).returncode
            == 0
        ):
            tmp.replace(dest)

    with ThreadPoolExecutor(4) as pool:
        list(pool.map(get, events(today)))
