"""Post-hoc count of questions any supplied model answered correctly.

No predictions are generated. Compare one sport at a time with the same
fixtures, player selection, questions, outcomes and forecast availability.
"""

import json
import sys
from contextlib import ExitStack


def correct(event):
    p = event.get("p")
    actual = event.get("actual")
    if p is None or actual is None:
        return False
    if isinstance(p, list):
        return p.index(max(p)) == actual
    return (p >= 0.5) == (actual > event.get("line", 0))


def compare(files):
    if len(files) < 2:
        raise ValueError("Supply at least two matching replays")
    possible = 0
    for games in zip(*(map(json.loads, f) for f in files), strict=True):
        if len({(g["tour"], g["id"], g["day"]) for g in games}) != 1:
            raise ValueError("Different fixtures or order")
        for rows in zip(*(g["events"] for g in games), strict=True):
            keys = {
                (e["key"], e.get("line"), e.get("actual"), e.get("p") is None)
                for e in rows
            }
            if len(keys) != 1:
                raise ValueError("Different questions, observations or availability")
            possible += any(map(correct, rows))
    return possible


if __name__ == "__main__":
    with ExitStack() as stack:
        print(compare([stack.enter_context(open(p)) for p in sys.argv[1:]]))
