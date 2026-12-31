"""Small raw records exercise the same replay entry point as the full archive."""

import csv
import io
import json
import unittest
from datetime import date
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import courts
from tennis_history import emit


def row(day, number, a, b):
    match = {
        "tourney_date": day,
        "match_num": number,
        "tourney_name": "Test",
        "tourney_id": "T",
        "score": "6-2 6-4",
        "surface": "Hard",
        "best_of": 3,
        "round": "R16",
    }
    for role, name in (("winner", a), ("loser", b)):
        match.update(
            {
                role + "_name": name,
                role + "_rank": 20,
                role + "_age": 24,
                role + "_ht": 180,
            }
        )
        for stat, value in dict(
            svpt=60,
            ace=4,
            df=1,
            bpSaved=3,
            bpFaced=4,
            **{"1stIn": 38, "1stWon": 27, "2ndWon": 12},
        ).items():
            match[role[0] + "_" + stat] = value
    return match


class DailyHistoryTest(unittest.TestCase):
    def test_freeze_whole_day_and_allow_one_prior_appearance(self):
        games = [
            row("20160102", 1, "A", "B"),
            row("20160102", 2, "C", "A"),
            row("20160103", 3, "B", "C"),
            row("20160104", 4, "A", "B"),
        ]
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "2016-01-042016.csv"
            with path.open("w") as f:
                out = csv.DictWriter(f, fieldnames=games[0])
                out.writeheader()
                out.writerows(games)
            with (
                patch.object(courts, "today", date(2016, 1, 4)),
                patch.object(courts, "year", 2016),
                patch.object(courts, "cache", Path(tmp)),
                patch("sys.stdout", new_callable=io.StringIO) as stream,
            ):
                courts.tennis("ATP", emit)
            first, second = [
                json.loads(line) for line in stream.getvalue().splitlines()
            ]
            self.assertEqual(len(first["games"]), 2)
            self.assertEqual(first["profiles"], {})
            self.assertEqual(
                second["profiles"]["B"]["all"][:8], [1, 0, 60, 38, 27, 12, 4, 1]
            )
            self.assertEqual(second["profiles"]["C"]["bio"][-1], 1)
            self.assertEqual(second["games"][0]["stats"][0]["df"], 1)

    def test_recent_opponents_and_player_stats_are_frozen_until_next_date(self):
        from tennis_context import contexts

        def match(a, b):
            return {
                "tourney_id": "T",
                "match_num": "1",
                "winner_name": a,
                "loser_name": b,
                "winner_rank": "8",
                "loser_rank": "17",
                "best_of": "3",
                "surface": "Grass",
                "stats": [
                    {"ace": 8, "df": 2, "bpFaced": 4, "svpt": 60},
                    {"ace": 2, "df": 4, "bpFaced": 9, "svpt": 60},
                ],
            }

        def day(stamp, games):
            return json.dumps({"day": stamp, "games": games, "profiles": {}})

        data = [
            day("20250101", [match("B", "A"), match("B", "A")]),
            day("20250102", [match("A", "B")]),
        ]
        first, second, later = [x[2] for x in contexts(data, "ATP")]
        self.assertEqual(first, second)
        self.assertEqual(later[5], 2)
        self.assertAlmostEqual(later[6], (24 + 4) / 420)
        self.assertAlmostEqual(later[9], (24 + 16) / 420)
        self.assertEqual(later[9], later[15])
        with self.assertRaises(ValueError):
            list(contexts(data[::-1], "ATP"))
