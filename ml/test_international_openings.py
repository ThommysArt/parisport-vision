import unittest

from international_openings import extract


class OpeningTest(unittest.TestCase):
    def test_only_three_opening_lines_and_ordered_team_ids_survive(self):
        def side(key, price):
            return {
                "team": {"$ref": f"https://example.org/teams/{key}?lang=en"},
                "open": {"moneyLine": {"american": price}},
                "close": {"moneyLine": {"american": "-500"}},
            }

        book = {
            "provider": {"id": "100"},
            "homeTeamOdds": side(23, "+200"),
            "awayTeamOdds": side(42, "-105"),
            "open": {"draw": {"american": "+250"}},
            "drawOdds": {"moneyLine": -900},
            "moneylineWinner": True,
        }
        self.assertEqual(
            extract([book, {**book, "provider": {"id": "999"}}]),
            [["100", ["23", "+200"], ["42", "-105"], "+250"]],
        )
        self.assertIsNone(extract([{**book, "open": {}}])[0][-1])
