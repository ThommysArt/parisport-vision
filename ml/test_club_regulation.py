from unittest import TestCase

from club_regulation import regulation_outcome


class TestRegulation(TestCase):
    def test_standalone_extra_time_winner_is_a_regulation_draw(self):
        self.assertEqual(regulation_outcome({}, {"score": "2"}, {"score": "1"}, []), 1)

    def test_second_leg_needs_the_first_leg_reversed(self):
        # The away side won 3-0 at home. At 90 minutes the home side had
        # to be three goals ahead. Extra-time goals change the aggregate.
        c = {"leg": {"value": 2}}
        h = {"score": "3", "aggregateScore": 3}
        a = {"score": "4", "aggregateScore": 7}
        self.assertEqual(regulation_outcome(c, h, a, [(3, 0)]), 0)
        self.assertEqual(regulation_outcome(c, a, h, [(0, 3)]), 2)

    def test_unknown_or_contradictory_evidence_stops_the_replay(self):
        h = {"score": "1", "aggregateScore": 2}
        for previous in [[], [(1, 1), (1, 1)], [(1, 0)]]:
            with self.assertRaises(ValueError):
                regulation_outcome({"leg": {"value": 2}}, h, h, previous)
        with self.assertRaises(ValueError):
            regulation_outcome({}, h, h, [])
