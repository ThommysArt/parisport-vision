"""Extra player and opponent features from earlier tennis records only."""

import json
import math
from collections import defaultdict, deque
from datetime import date


def rates(matches, tour):
    # Regularize against fixed priors for the first few appearances.
    ace, df = (0.08, 0.036) if tour == "ATP" else (0.04, 0.05)
    result = []
    for side in (0, 1):
        points = sum(pair[side]["svpt"] for pair in matches)
        for key, prior in (("ace", ace), ("df", df), ("bpFaced", 0.10)):
            result.append(
                (sum(pair[side][key] for pair in matches) + 300 * prior)
                / (300 + points)
            )
    return result


def contexts(daily, tour):
    history = defaultdict(lambda: deque(maxlen=30))
    previous = None
    for line in daily:
        snapshot = json.loads(line)
        day = snapshot["day"]
        if previous is not None and day <= previous:
            raise ValueError("Snapshots must be in increasing date order")
        previous = day
        updates = []
        for i, row in enumerate(snapshot["games"]):
            surface = row["surface"]
            features = [
                int(row["best_of"]) == 5,
                surface == "Grass",
                surface == "Clay",
            ]
            people = [
                (row[role + "_name"], row[role + "_rank"])
                for role in ("winner", "loser")
            ]
            # Keep the JS simulator's UTF-16 ordering, independent of the result.
            for name, rank in sorted(people, key=lambda x: x[0].encode("utf-16-be")):
                profile = snapshot["profiles"].get(name, {})
                matches = history[name]
                features.extend(
                    [
                        math.log(float(rank or 150)),
                        profile.get("rating", [1500])[0],
                        len(matches),
                        *rates(matches, tour),
                    ]
                )
            key = "-".join([tour, day, row["tourney_id"], row["match_num"], str(i)])
            yield key, (date.fromisoformat(day) - date(1970, 1, 1)).days, features
            # Only update once the entire date has been forecast.
            stats = row["stats"]
            if all(
                s["svpt"]
                and s["svpt"] >= 12
                and all(s[k] is not None for k in ("ace", "df", "bpFaced"))
                for s in stats
            ):
                for j, (name, _) in enumerate(people):
                    updates.append((name, (stats[j], stats[1 - j])))
        for name, pair in updates:
            history[name].append(pair)


def attach(games, daily):
    for g, (key, day, features) in zip(
        games, contexts(daily, games[0]["tour"]), strict=True
    ):
        if (key, day) != (g["id"], g["day"]):
            raise ValueError("Tennis history does not match replay")
        g["context"] = features
