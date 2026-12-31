"""Resample winner accuracy at 85% coverage in paired event replays."""

import argparse
import json
from pathlib import Path

import numpy as np
from expert_gate import align
from paired_coverage import resample


def compare(pairs, draws):
    weeks, control, joint = [], [], []
    seen = set()
    for left, right in pairs:
        with left.open() as a, right.open() as b:
            for x, y in zip(a, b, strict=True):
                first, second = json.loads(x), json.loads(y)
                align(first, second)
                key = (first["tour"], first["id"])
                if key in seen:
                    raise ValueError("Duplicate fixture")
                seen.add(key)
                weeks.append((first["day"] + 3) // 7)
                for game, sample in ((first, control), (second, joint)):
                    row = game["events"][0]
                    if row["key"] != "winner":
                        raise ValueError("Missing winner question")
                    p = row.get("p")
                    if p is None or row.get("actual") is None:
                        continue
                    if isinstance(p, list):
                        confidence = max(p)
                        pick = p.index(confidence)
                    else:
                        confidence = max(p, 1 - p)
                        pick = int(p >= 0.5)
                    sample.append((confidence, pick == row["actual"], len(weeks) - 1))
    return resample(weeks, control, joint, draws, 85)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pair", nargs=2, type=Path, action="append", required=True)
    parser.add_argument("--draws", type=int, default=1000)
    args = parser.parse_args()
    _, gain = compare(args.pair, args.draws)
    print(
        "Paired change in percentage points, 95% weekly bootstrap interval",
        np.quantile(100 * gain, [0.025, 0.975]),
    )
