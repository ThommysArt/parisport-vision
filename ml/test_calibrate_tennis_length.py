from datetime import date
from unittest import TestCase

from calibrate_tennis_length import fit


class TestLengthFit(TestCase):
    def test_decider_correction_uses_conditional_odds(self):
        day = (date(2023, 10, 1) - date(1970, 1, 1)).days
        row = dict(day=day, conditional=0.5, played=0)
        self.assertEqual(fit([row, row, dict(row, played=1)]), (3, 1, 0.5))
        with self.assertRaises(ValueError):
            fit([row, dict(row, played=1, day=day + 366)])
        with self.assertRaises(ValueError):
            fit([row, dict(row, played=1, conditional=1)])
        with self.assertRaises(ValueError):
            fit([row, row])
