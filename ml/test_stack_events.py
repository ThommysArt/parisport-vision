"""Small temporal leakage tests for the optional classifier."""

import unittest
from copy import deepcopy
from importlib.util import find_spec


@unittest.skipUnless(find_spec("sklearn"), "Optional scikit-learn experiment")
class AnnualTest(unittest.TestCase):
    def test_future_results_do_not_change_forecasts(self):
        from stack_events import stack

        def game(i, day):
            return {
                "tour": "ATP",
                "day": day,
                "events": [
                    {"key": "winner", "p": 0.4, "actual": i % 2},
                    {
                        "key": "aces",
                        "p": 0.85 if i % 2 else 0.1,
                        "line": 3.5,
                        "mean": 5 if i % 2 else 2,
                        "actual": 5 if i % 2 else 2,
                    },
                ],
            }

        # Feed the forecast year first to catch accidental row-order training.
        rows = [game(1, 20090), game(0, 20090)] + [game(i, 19724) for i in range(500)]
        altered = deepcopy(rows)
        for event in altered[0]["events"]:
            del event["actual"]
        altered[1]["events"][0]["actual"] = 1
        for data in (rows, altered):
            stack(data, direct=True)
            self.assertEqual(data[2], game(0, 19724))
            self.assertGreater(data[0]["events"][0]["p"], 0.8)
            self.assertLess(data[1]["events"][0]["p"], 0.2)
            self.assertEqual(data[0]["events"][1]["mean"], 5)
        for i in range(2):
            for a, b in zip(rows[i]["events"], altered[i]["events"], strict=True):
                self.assertAlmostEqual(a["p"], b["p"])
