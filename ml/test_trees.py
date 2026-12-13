from unittest import TestCase

import numpy as np

from trees import train


class TestTrees(TestCase):
    def test_future_outcomes_and_feature_values_are_excluded(self):
        # Both views of each fixture must stay on the same side of the cutoff.
        past = np.array([[1, 0, 1, -1], [1, 3, 1, 1]] * 200, dtype=float)
        future = np.array([[2, 19, 1, 50], [2, 0, 1, -50]] * 200, dtype=float)
        expected = train(past, 2, rounds=3)
        self.assertEqual(expected, train(np.vstack([past, future]), 2, rounds=3))
        self.assertEqual(expected["count"], 200)
        root = expected["trees"][0]
        self.assertEqual(root["feature"], 1)
        self.assertLess(root["low"], 0)
        self.assertGreater(root["high"], 0)
