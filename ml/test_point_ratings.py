import unittest

from point_ratings import PointRatings


class TestPointRatings(unittest.TestCase):
    def test_surface_and_recency(self):
        state = PointRatings()
        state.observe(["A", "B"], "Clay", [0.7, 0.6])
        a, b = state.ratings["A"], state.ratings["B"]
        self.assertEqual(a, [-x for x in b])
        self.assertGreater(a[0], a[3])
        self.assertGreater(a[3], a[1])
        self.assertEqual([a[2], a[4]], [0, 0])
        state.decay()
        self.assertEqual(state.ratings["A"], [0.9 * v for v in a])

    def test_opponent_strength_and_outlier_bounds(self):
        state = PointRatings()
        state.observe(["Strong", "Weak"], "Grass", [1, 0])
        self.assertAlmostEqual(state.ratings["Strong"][0], 0.024)
        state.observe(["A", "Strong"], "Hard", [0.6, 0.6])
        state.observe(["B", "Weak"], "Hard", [0.6, 0.6])
        self.assertGreater(state.ratings["A"][0], state.ratings["B"][0])
        self.assertEqual(state.ratings["A"][2], 0)
        state.observe(["C", "D"], "Hard", [1.01, 0.3])
        self.assertNotIn("C", state.ratings)
