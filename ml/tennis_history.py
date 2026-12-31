"""Emit daily snapshots of the same serve, return, rating and bio features as the app."""

import json
import sys

from courts import tennis


def emit(day, rows, profiles, serve):
    fields = (
        "winner_name",
        "loser_name",
        "winner_rank",
        "loser_rank",
        "surface",
        "round",
        "tourney_name",
        "tourney_id",
        "match_num",
        "best_of",
        "score",
    )
    stats = ("ace", "df", "svpt", "bpSaved", "bpFaced")
    games = []
    for row in rows:
        game = {key: row[key] for key in fields}
        game["stats"] = [
            {
                key: int(float(row[side + key])) if row[side + key] else None
                for key in stats
            }
            for side in ("w_", "l_")
        ]
        games.append(game)
    print(
        json.dumps(
            {"day": day, "games": games, "profiles": profiles, "serve": serve},
            allow_nan=False,
        )
    )


if __name__ == "__main__":
    if sys.argv[1] not in ("ATP", "WTA"):
        raise ValueError("Expected ATP or WTA")
    tennis(sys.argv[1], emit)
