"""Experimental event-informed classifier. One sport per invocation.

Fit once a year, before predicting that year. Replace only probabilities.
Keep the simulator's means, observation gaps and unanswered questions.
No model weights or raw player information are shipped.
"""

import argparse
import json
import sys
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from compare_events import features, label
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from tennis_context import attach


def stack(games, direct=False, winner_only=False):
    if len({g["tour"] for g in games}) != 1:
        raise ValueError("Supply exactly one sport")
    if len({tuple(e["key"] for e in g["events"]) for g in games}) != 1:
        raise ValueError("Inconsistent event order")
    data = [g for g in games if g["events"][0].get("p") is not None]
    # Build these once, so no fitted forecast becomes another target's input.
    x = np.asarray(
        [
            features(g["events"][:1])
            if winner_only
            else features(g["events"]) + g.get("context", [])
            for g in data
        ]
    )
    years = np.array([(date(1970, 1, 1) + timedelta(days=g["day"])).year for g in data])
    for year in sorted(set(years))[1:]:
        earlier = years < year
        leagues = sorted(
            {g["league"] for g, past in zip(data, earlier) if past and "league" in g}
        )
        inputs = x
        if leagues:
            codes = np.array(
                [[float(g.get("league") == code) for code in leagues] for g in data]
            )
            inputs = np.column_stack([x, codes])
        for i in range(1 if winner_only else len(data[0]["events"])):
            rows = [g["events"][i] for g in data]
            issued = np.array([e.get("p") is not None for e in rows])
            # No test-year box, availability, or score can enter this mask.
            test = issued & (years == year)
            if not test.any():
                continue
            train = [
                j
                for j in np.flatnonzero(earlier & issued)
                if rows[j].get("actual") is not None
            ]
            if len(train) < 500:
                continue
            labels = [label(rows[j]) for j in train]
            sample = rows[train[0]]["p"]
            classes = len(sample) if isinstance(sample, list) else 2
            if set(labels) != set(range(classes)):
                continue
            model = make_pipeline(
                StandardScaler(), LogisticRegression(alpha=20, max_iter=400)
            )
            model.fit(inputs[train], labels)
            predictions = model.predict_proba(inputs[test])
            for j, p in zip(np.flatnonzero(test), predictions, strict=True):
                base = rows[j]["p"]
                if isinstance(base, list):
                    rows[j]["p"] = (p if direct else (base + p) / 2).tolist()
                else:
                    rows[j]["p"] = float(p[1] if direct else (base + p[1]) / 2)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--direct",
        action="store_true",
        help="Use the annual classifier alone where available",
    )
    experiment = parser.add_mutually_exclusive_group()
    experiment.add_argument(
        "--winner-only",
        action="store_true",
        help="Refit only winners from the original match probabilities and league",
    )
    experiment.add_argument(
        "--tennis-history",
        type=Path,
        help="Daily snapshots from tennis_history.py for this tour",
    )
    experiment.add_argument(
        "--team-history",
        action="store_true",
        help="Use earlier minutes, player rates and opponent statistics",
    )
    args = parser.parse_args()
    games = [json.loads(line) for line in sys.stdin]
    if args.team_history:
        if not all(
            g["tour"] in ("NBA", "Football") and g.get("context") for g in games
        ):
            raise ValueError("Rebuild the team replay with historical statistics")
    else:
        for game in games:
            game.pop("context", None)
    if args.tennis_history:
        with args.tennis_history.open() as daily:
            attach(games, daily)
    stack(games, args.direct, args.winner_only)
    for game in games:
        game.pop("context", None)
        print(json.dumps(game, separators=(",", ":")))
