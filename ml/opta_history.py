"""Extract regulation player boxes from local pannadata Parquet files.

Sparse Opta counters use null for no recorded action. Only accept boxes
with at least eleven participants per side and touch or shot coverage.
Never join on a score or an individual result.
"""

import argparse
import json
import sys
from collections import Counter, defaultdict
from datetime import date
from itertools import groupby
from pathlib import Path

from fixture_names import align

CODES = {
    "EPL": "E0",
    "Championship": "E1",
    "La_Liga": "SP1",
    "Bundesliga": "D1",
    "Serie_A": "I1",
    "Ligue_1": "F1",
    "Primeira_Liga": "P1",
    "Eredivisie": "N1",
    "Super_Lig": "T1",
    "Belgian_First_Division": "B1",
    "Scottish_Premiership": "SC0",
    **dict.fromkeys(
        (
            "UCL",
            "UEL",
            "Conference_League",
            "CONMEBOL_Libertadores",
            "AFC_Champions_League_Elite",
            "CONMEBOL_Sudamericana",
            "CAF_CL",
            "Concacaf_Champions_Cup",
            "Club_World_Cup",
            "UEFA_Super_Cup",
            "FIFA_Intercontinental_Cup",
            "CAF_Confederation_Cup",
            "OFC_Champions_League",
        ),
        "CLUB",
    ),
    **dict.fromkeys(
        (
            "UEFA_Nations_League",
            "UEFA_Euro_Qualifiers",
            "UEFA_Euros",
            "World_Cup",
            "AFCON",
            "Copa_America",
            "AFC_Asian_Cup",
            "Intl_Friendlies",
            "UEFA_WC_Qualifiers",
            "CAF_WC_Qualifiers",
            "AFC_WC_Qualifiers",
            "CONMEBOL_WC_Qualifiers",
            "Concacaf_WC_Qualifiers",
            "CONCACAF_Gold_Cup",
            "Asian_Cup_Qualifiers",
            "Concacaf_Nations_League",
            "AFCON_Qualifiers",
        ),
        "INT",
    ),
}
EPOCH = date(1970, 1, 1)


def valid(box):
    return (
        len(box) >= 11
        and len({p[0] for p in box}) == len(box)
        and 810 <= sum(p[3] for p in box) <= 1010
        and all(0 <= p[1] <= p[5] <= p[4] and 0 < p[3] <= 90 and p[2] >= 0 for p in box)
    )


def extract(folder, files):
    import duckdb

    db = duckdb.connect(config={"threads": 2, "memory_limit": "2GB"})
    games = []
    for mid, competition, stamp, a, b in db.execute(
        """
        SELECT match_id,competition,substring(match_date,1,10),home_team_id,away_team_id
        FROM read_parquet(?) WHERE match_status='Played' AND match_date>='2015-08'
    """,
        [str(folder / "opta_fixtures.parquet")],
    ).fetchall():
        if competition in CODES:
            games.append(
                (
                    mid,
                    CODES[competition],
                    (date.fromisoformat(stamp) - EPOCH).days,
                    a,
                    b,
                )
            )
    fixtures, names = align(files, games)
    matched = {}
    for mid, code, d, a, b in games:
        h, v = names.get((code, a)), names.get((code, b))
        # Include an earlier warm-up for teams whose names resolve from
        # the replay calendar. Never add those games to the scored schedule.
        warmup = d < (date(2016, 1, 1) - EPOCH).days and h and v
        if warmup or (code, d, h, v) in fixtures:
            matched[mid] = (code, d, h, v, a, b)
    db.execute("create temp table selected(mid varchar)")
    db.execute("insert into selected select unnest(?)", [list(matched)])
    # Keep one group in memory at a time. Include earlier box touches,
    # key passes, chance creation, penalty involvement and defensive work.
    cur = db.execute(
        """
        SELECT match_id,team_id,player_id,goals,goalAssist,minsPlayed,totalScoringAtt,
          ontargetScoringAtt,gameStarted,touchesInOppBox,attemptsIbox,totalAttAssist,
          bigChanceCreated,bigChanceMissed,bigChanceScored,attPenGoal,attPenTarget,
          touches,successfulFinalThirdPasses,wonTackle,interception,accurateCross
        FROM read_parquet(?) SEMI JOIN selected ON match_id=mid
        WHERE minsPlayed>0 ORDER BY match_id,team_id,player_id
    """,
        [str(folder / "opta_player_stats.parquet")],
    )
    counts = Counter()

    def rows():
        while batch := cur.fetchmany(20000):
            yield from batch

    for mid, records in groupby(rows(), key=lambda x: x[0]):
        code, d, h, v, a, b = matched[mid]
        boxes = defaultdict(list)
        for _, team, player, *values in records:
            boxes[team].append([player, *[int(n or 0) for n in values]])
        pair = [boxes[a], boxes[b]]
        # Earlier Scottish feeds report shots but omit touches.
        detailed = all(sum(p[15] for p in box) > 100 for box in pair)
        recorded = any(p[4] > 0 for box in pair for p in box)
        if all(map(valid, pair)) and (detailed or recorded):
            counts[code] += 1
            yield [d, h, v, *pair]
    print(dict(counts), file=sys.stderr)
    db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("fixtures", type=Path, nargs="+")
    args = parser.parse_args()
    print("[")
    for i, game in enumerate(extract(args.folder, args.fixtures)):
        print("," if i else "", json.dumps(game, separators=(",", ":")))
    print("]")
