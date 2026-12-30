from unittest import TestCase

import numpy as np
from scipy.stats import skellam

from calibrate_domestic import fit


class TestDomesticCalibration(TestCase):
    def test_recovers_strength_difference_with_nonzero_draw_dependence(self):
        # A deterministic set of frequencies approximates a known population.
        # The estimator must handle a nonzero offset and a home intercept.
        rows = []
        for feature in (-1, 1):
            gap = 0.1 + feature * 0.3 + 0.05
            home = 1.4 * np.exp(gap)
            away = 1.4 * np.exp(-gap)
            shift = 0.08 * home * away * np.exp(-home - away)
            wins = round(5000 * (skellam.sf(0, home, away) - shift))
            draws = round(5000 * (skellam.pmf(0, home, away) + 2 * shift))
            inputs = [np.log(1.4), 0.05, 0.08, 1, feature]
            rows += [[1, 0, *inputs]] * wins
            rows += [[1, 1, *inputs]] * draws
            rows += [[0, 1, *inputs]] * (5000 - wins - draws)
        np.testing.assert_allclose(fit(np.asarray(rows)), [0.1, 0.3], atol=0.005)
