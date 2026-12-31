"""Optional local evaluation from 11footy (CC BY-NC 4.0), never bundled.

Pass 11footy.db and the football prediction JSON files to this script. Only
fixture dates, league codes and ordered team names enter the ID crosswalk.
"""

import json
import sqlite3
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

from fixture_names import align

leagues = {
    "PL": "E0",
    "ELC": "E1",
    "LL": "SP1",
    "SA": "I1",
    "BL": "D1",
    "L1": "F1",
    "CL": "CLUB",
    "CLQ": "CLUB",
    "EL": "CLUB",
    "ELQ": "CLUB",
    "ECL": "CLUB",
    "ECLQ": "CLUB",
    "USC": "CLUB",
}
db = sqlite3.connect(Path(sys.argv[1]).resolve().as_uri() + "?mode=ro", uri=True)

matches = []
for mid, comp, kind, d, a, b in db.execute("""
    SELECT match_id,competition_code,kind,local_date,home_team_id,away_team_id
    FROM matches JOIN teams ON home_team_id=team_id
    WHERE status='played' AND local_date>='2016-01-01' AND extra_time_played=0
"""):
    code = "INT" if kind == "nation" else leagues.get(comp)
    if not code:
        continue
    day = (date.fromisoformat(d) - date(1970, 1, 1)).days
    matches.append((mid, code, day, a, b))
fixtures, names = align(sys.argv[2:], matches)
by_id = {}
for mid, code, day, a, b in matches:
    h = names.get((code, a))
    v = names.get((code, b))
    if (code, day, h, v) in fixtures:
        by_id[mid] = (day, h, v, a, b)
boxes = defaultdict(lambda: defaultdict(list))
for mid, team, player, goals, assists, minutes, shots, target in db.execute("""
    SELECT match_id,team_id,player_id,goals,assists,minutes_played,shots,shots_on_target
    FROM player_match_statistics WHERE appeared=1
"""):
    if mid in by_id and None not in (goals, assists, shots, target):
        boxes[mid][team].append([player, goals, assists, minutes, shots, target])
result = []
for mid, teams in boxes.items():
    day, home, away, a, b = by_id[mid]
    pair = [teams[a], teams[b]]
    # Some feeds list an entire team sheet with no recorded shot events.
    if min(map(len, pair)) >= 11 and sum(p[4] for team in pair for p in team) > 0:
        result.append([day, home, away, *pair])
json.dump(result, sys.stdout, separators=(",", ":"))
