"""Chronological and cross-provider checks for component forecasts."""

import importlib.util
import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path
from unittest.mock import patch

import numpy as np
from opta_history import valid
from phase_blend import trust
from phase_calibration import calibrate
from phase_inputs import basketball as nba_inputs
from phase_inputs import hold, tennis
from phase_model import parts, residual
from phase_trees import predict
from short_history import adjust_cohort, basketball


class ComponentsTest(unittest.TestCase):
    def test_partial_duplicate_or_extra_time_boxes_are_rejected(self):
        team = [[i, 0, 0, 90, 1, 1] for i in range(11)]
        self.assertTrue(valid(team))
        self.assertFalse(valid(team[:-1]))
        self.assertFalse(valid(team + [team[0]]))
        team[0][3] = 120
        self.assertFalse(valid(team))
        team[0][3] = 90
        team[0][5] = 2
        self.assertFalse(valid(team))

    def test_service_games_and_receiver_breaks(self):
        self.assertAlmostEqual(hold(0.5), 0.5)
        self.assertAlmostEqual(hold(0.7) + hold(0.3), 1)
        self.assertGreater(hold(0.7), 0.7)
        left, right = [0.1] * 20, [0.1] * 20
        left[2] = 0.6
        right[6] = 0.8
        events = [{} for _ in range(13)]
        events[3]["mean"] = 20
        _, _, pred = parts(
            {"tour": "ATP", "events": events, "phases": [[0.1], left, right]}
        )
        self.assertAlmostEqual(pred[0][4], 2)
        self.assertAlmostEqual(pred[0][1], pred[0][0] * 0.4)

    def test_chart_and_player_form_freeze_before_the_whole_day(self):
        def match(i):
            return {
                "tourney_id": "tour",
                "match_num": i,
                "tourney_name": "City",
                "round": "R32",
                "winner_name": "A",
                "loser_name": "B",
                "winner_rank": "3",
                "loser_rank": "9",
                "surface": "Clay",
                "best_of": "3",
                "stats": [{"ace": 7, "df": 2, "svpt": 90, "bpFaced": 4}] * 2,
            }

        frames = [
            {"day": "20240101", "profiles": {}, "games": [match(1), match(2)]},
            {"day": "20240102", "profiles": {}, "games": [match(3)]},
        ]
        games = [
            {"tour": "ATP", "id": f"ATP-{s['day']}-tour-{m['match_num']}-{i}"}
            for s in frames
            for i, m in enumerate(s["games"])
        ]
        with (
            tempfile.TemporaryDirectory() as name,
            patch(
                "phase_inputs.charts",
                return_value=[("20240101", "a", [80, 80, 40, 20, 0, 0, 0, 0])],
            ),
        ):
            path = Path(name) / "daily"
            path.write_text("\n".join(map(json.dumps, frames)))
            tennis(games, path, None)
        self.assertEqual(games[0]["phases"], games[1]["phases"])
        self.assertEqual(games[1]["phases"][1][14], 0)
        self.assertEqual(games[2]["phases"][1][14], 160)
        self.assertNotEqual(games[1]["phases"][0], games[2]["phases"][0])

    def test_phase_corrections_and_trust_ignore_current_outcomes(self):
        x = np.ones((601, 2))
        years = np.array([2024] * 600 + [2025])
        ok = np.ones(601, dtype=bool)
        p = np.full(601, 0.3)
        q = np.full(601, 0.6)
        y = np.ones(601)
        first = residual(x, years, p[:, None], y[:, None], ok, 100)
        w = trust(p, q, y, years, ok)
        self.assertGreater(w[-1], 0)
        self.assertEqual(w[0], 0)
        y[-1] = 0
        np.testing.assert_array_equal(w, trust(p, q, y, years, ok))
        np.testing.assert_array_equal(
            first, residual(x, years, p[:, None], y[:, None], ok, 100)
        )
        ok[:600] = False
        self.assertTrue((trust(p, q, y, years, ok) == 0).all())

    def test_line_calibration_uses_only_settled_earlier_seasons(self):
        dates = np.array([2024] * 500 + [2025] * 2)
        p = np.linspace(0.1, 0.6, len(dates))
        y = np.ones(len(dates))
        first = calibrate(p, y, dates)
        np.testing.assert_array_equal(first[:500], p[:500])
        self.assertGreater(first[-1], p[-1])
        self.assertGreaterEqual(first[-1], first[-2])
        y[-2:] = [0, np.nan]
        np.testing.assert_array_equal(first, calibrate(p, y, dates))
        y[0] = np.nan
        np.testing.assert_array_equal(p, calibrate(p, y, dates))

    @unittest.skipUnless(importlib.util.find_spec("sklearn"), "optional tree expert")
    def test_tree_weights_require_a_prior_season_of_predictions(self):
        dates = np.repeat([2023, 2024, 2025], 1000)
        x = np.ones((len(dates), 1))
        p = np.full(len(dates), 0.4)
        y = np.ones(len(dates))
        ok = np.ones(len(dates), dtype=bool)
        first = predict(x, dates, p, y, ok)
        np.testing.assert_array_equal(p[:2000], first[:2000])
        self.assertGreater(first[-1], p[-1])
        y[2000:] = 0
        np.testing.assert_array_equal(first, predict(x, dates, p, y, ok))
        ok[1000:2000] = False
        np.testing.assert_array_equal(p, predict(x, dates, p, y, ok))

    def test_cold_calibration_does_not_read_current_year(self):
        games = [
            {
                "day": day,
                "events": [
                    {"key": "winner", "p": 0.4},
                    {
                        "key": "player assists",
                        "p": 0.6,
                        "mean": 1.1,
                        "line": 0.5,
                        "actual": 0,
                        "fallback": "prior rotation",
                    },
                ],
            }
            for day in [19724, 19725, 20090]
        ]
        other = deepcopy(games)
        other[-1]["events"][1].pop("actual")
        for group in (games, other):
            adjust_cohort(group)
        self.assertEqual(games[1]["events"][1]["p"], 0.6)
        self.assertLess(games[2]["events"][1]["p"], 0.6)
        self.assertEqual(games[2]["events"][1]["p"], other[2]["events"][1]["p"])

    def test_nba_features_freeze_before_tipoff_and_exclude_games_in_progress(self):
        games = [{"id": key} for key in ("first", "second", "third")]
        schedule = {
            g["id"]: [
                f"2024-01-01T{hour:02}:00:00Z",
                ["A"] + [0] * 8,
                ["B"] + [0] * 8,
                None,
            ]
            for g, hour in zip(games, (1, 5, 8), strict=True)
        }
        boxes = {
            g["id"]: {"A": [["player", points, 3, 5, 2, 35]]}
            for g, points in zip(games, (20, 40, 60), strict=True)
        }
        shots = {
            (g["id"], "A", "player"): [15, 8, 7, 2, 2, 2, 2, 3, 1, 1, 1, 1]
            for g in games
        }
        with (
            tempfile.TemporaryDirectory() as name,
            patch("phase_inputs.nba_shots", return_value=shots),
        ):
            cache = Path(name)
            (cache / "nba-replay.json").write_text(json.dumps(schedule))
            (cache / "boxes").write_text(json.dumps(boxes))
            nba_inputs(games, cache, cache, cache / "boxes")
        self.assertEqual([g["phases"][1][0] for g in games], [0, 0, 1])
        self.assertEqual(games[-1]["phases"][1][18], 20)
        self.assertEqual(games[-1]["phases"][2][0], 0)

    def test_nba_fallback_needs_history_and_never_replaces_a_forecast(self):
        game = {"day": 20090, "id": "x", "events": [{} for _ in range(16)]}
        game["events"][5]["p"] = 0.7
        first = [0] * 30
        first[0] = 4
        with tempfile.TemporaryDirectory() as name:
            path = Path(name) / "features"
            path.write_text(
                json.dumps({"day": 20090, "id": "x", "phases": [[], first, [0] * 30]})
            )
            basketball([game], path)
        self.assertEqual(game["events"][5], {"p": 0.7})
        self.assertIn("fallback", game["events"][6])
        self.assertNotIn("p", game["events"][12])
