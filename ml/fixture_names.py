"""Resolve historical IDs from ordered league calendars, without scores."""

import json
from collections import Counter, defaultdict
from pathlib import Path


def align(files, matches):
    dates = defaultdict(set)
    fixtures = set()
    for file in files:
        for row in json.loads(Path(file).read_text()):
            day = row.get("day", row.get("d"))
            code = row["code"]
            fixtures.add((code, day, row["home"], row["away"]))
            for i, k in enumerate(("home", "away")):
                dates[code, day, i].add(row[k])

    votes = defaultdict(Counter)
    seen = Counter()
    for _, code, day, a, b in matches:
        for side, team in enumerate((a, b)):
            if candidates := dates[code, day, side]:
                seen[code, team] += 1
                votes[code, team].update(candidates)

    names = {}
    for key, counts in votes.items():
        first, *others = counts.most_common(2)
        if first[1] >= max(3, 0.65 * seen[key]) and (
            not others or first[1] >= others[0][1] + 2
        ):
            names[key] = first[0]
    return fixtures, names
