from datetime import date, timedelta
from unittest import TestCase
import numpy as np
from train import fit, evaluate, paired_intervals
from unittest.mock import patch


class TestTraining(TestCase):
    def test_paired_intervals_identical_predictions(self):
        dates = [date(2025, 8, i) for i in [1, 2, 9]]
        actual = np.array([[True, False, False, True]] * 3)
        p = np.array([[0.5, 0.3, 0.2, 0.6]] * 3)
        bounds = paired_intervals(dates, actual, p, p)
        self.assertTrue(all(pair == [0, 0] for pair in bounds.values()))

    def test_strict_window(self):
        cutoff = date(2025, 8, 1)
        sample = [(cutoff - timedelta(days=i), "A", "B", 1, 2) for i in [1, 730]]
        poison = [(cutoff - timedelta(days=i), "C", "D", 80, 70) for i in [731, 0, -1]]
        self.assertEqual(fit(sample, cutoff), fit(sample + poison, cutoff))
        self.assertEqual(fit(sample, cutoff)["count"], 2)

    @patch("train.consensus", return_value={})
    def test_only_future_matches_are_scored(self, _):
        matches = [
            (date(2025, 7, 1), "A", "B", 1, 1),
            (date(2025, 8, 1), "C", "A", 2, 3),
        ]
        report = evaluate({"mock": matches}, date(2025, 8, 2))
        self.assertEqual(report["all"]["n"], 1)
        self.assertAlmostEqual(report["mock"]["model"]["logLoss"], 1.06205, places=4)
