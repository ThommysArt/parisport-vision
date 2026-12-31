"""Chronological and missing-data invariants for the expert pipeline."""

import io
import json
import unittest
from copy import deepcopy
from importlib.util import find_spec
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import numpy as np
from expert_gate import combine, run, weights
from expert_inputs import football
from multitask import targets, walk


class ExpertTest(unittest.TestCase):
    def test_multitask_is_blind_to_same_year_labels(self):
        def match(i, day):
            return {
                "tour": "ATP",
                "id": str(i),
                "day": day,
                "events": [
                    {"key": "winner", "p": 0.6, "actual": i % 2},
                    {
                        "key": "aces",
                        "p": 0.85 if i % 2 else 0.25,
                        "line": 3.5,
                        "actual": 6 if i % 2 else 1,
                        "mean": 4,
                    },
                    {"key": "double faults", "actual": 3, "line": 2.5},
                ],
            }

        first = [match(501, 20090)] + [match(i, 19724) for i in range(500)]
        other = deepcopy(first)
        for e in other[0]["events"]:
            e.pop("actual")
        for data in (first, other):
            walk(data, epochs=3)
            self.assertEqual(data[1], match(0, 19724))
            self.assertNotIn("p", data[0]["events"][2])
        for a, b in zip(first[0]["events"], other[0]["events"], strict=True):
            for key in ("p", "mean"):
                self.assertEqual(a.get(key), b.get(key))
        _, _, mask = targets([other[0]], 2, 3)
        self.assertFalse(mask.any())

    def test_gate_learns_only_from_earlier_verified_forecasts(self):
        years = np.array([2024, 2023, 2023, 2025])
        group = np.zeros(4)
        loss = np.array([[1.0, 0.0], [0.0, 1.0], [1.0, 0.0], [1.0, 0.0]])
        ok = np.array([True, True, False, True])
        w = weights(loss, group, years, ok)
        self.assertTrue(np.allclose(w.sum(1), 1))
        self.assertTrue(np.allclose(w[1], [0.5, 0.5]))
        self.assertGreater(w[0, 0], 0.5)
        loss[0] = [0, 1]
        updated = weights(loss, group, years, ok)
        np.testing.assert_array_equal(w[:3], updated[:3])
        self.assertGreater(updated[3, 0], w[3, 0])

    def test_same_day_results_cannot_affect_team_inputs(self):
        games = [
            {"id": json.dumps([day, "A", b]), "day": day, "league": "E0"}
            for day, b in [(19000, "B"), (19000, "C"), (19001, "B")]
        ]
        with TemporaryDirectory() as tmp, patch("train.consensus", return_value={}):
            path = Path(tmp) / "fixtures.json"
            path.write_text(
                json.dumps(
                    [
                        {
                            "code": "E0",
                            "day": g["day"],
                            "home": "A",
                            "away": json.loads(g["id"])[2],
                            "score": [4, 0],
                        }
                        for g in games
                    ]
                )
            )
            football(games, None, [path])
        self.assertEqual(games[1]["experts"]["form0"][0], 0)
        self.assertEqual(games[2]["experts"]["form0"][:2], [2, 4])

    def test_alignment_and_tie_breaks(self):
        game = {
            "tour": "ATP",
            "day": 18000,
            "id": "x",
            "events": [{"key": "winner", "p": 0.5, "actual": 1}],
        }

        def stream():
            return io.StringIO(json.dumps(game))

        games, pred, means = run([stream(), stream()])
        report = combine(games, pred, means, ["first", "second"])
        self.assertEqual(report["0 winner"]["combined"]["correct"], 1)
        original = stream()
        game["events"][0]["actual"] = 0
        with self.assertRaises(ValueError):
            run([original, stream()])

    @unittest.skipUnless(find_spec("sklearn"), "Optional scikit-learn experiment")
    def test_joint_result_uses_prior_states_and_preserves_unissued_lines(self):
        from joint_outcomes import fit

        def match(i, day):
            score = [(2, 0), (0, 0), (0, 1)][i % 3]
            return {
                "tour": "Football",
                "day": day,
                "events": [
                    {"key": "winner", "p": [0.2, 0.3, 0.5], "actual": i % 3},
                    *[
                        {
                            "key": f"Goals {j + 0.5}",
                            "line": j + 0.5,
                            "p": 0.25,
                            "actual": sum(score),
                        }
                        for j in range(5)
                    ],
                    {"key": "Both teams score", "p": 0.4, "actual": 0},
                ],
            }

        games = [match(i, 19724) for i in range(501)]
        a, b, missing = [match(i, 20090) for i in range(3)]
        for row in b["events"]:
            row.pop("actual")
        missing["events"][1].pop("p")
        fit([*games, a, b, missing])
        for x, y in zip(a["events"], b["events"], strict=True):
            self.assertEqual(x["p"], y["p"])
        self.assertNotIn("p", missing["events"][1])
        self.assertEqual(a["events"][-1]["p"], 0)
        self.assertAlmostEqual(a["events"][2]["p"], a["events"][0]["p"][0])
        self.assertAlmostEqual(a["events"][1]["p"], 1 - a["events"][0]["p"][1])

    def test_paired_winners_respect_ties_and_unavailable_forecasts(self):
        from paired_winners import compare

        with TemporaryDirectory() as tmp:
            a = Path(tmp) / "control"
            b = Path(tmp) / "joint"
            games = [
                {
                    "id": str(i),
                    "tour": "WTA",
                    "day": 20090,
                    "events": [{"key": "winner", "p": 0.5, "actual": 1}],
                }
                for i in range(10)
            ]
            a.write_text("".join(json.dumps(g) + "\n" for g in games))
            for g in games:
                g["events"][0]["p"] = 0.4
            b.write_text("".join(json.dumps(g) + "\n" for g in games))
            _, changes = compare([(a, b)], 3)
            np.testing.assert_array_equal(changes, [-1, -1, -1])
            for g in games[:2]:
                g["events"][0].pop("actual")
            a.write_text("".join(json.dumps(g) + "\n" for g in games))
            with self.assertRaisesRegex(ValueError, "Insufficient verified"):
                compare([(a, a)], 3)
