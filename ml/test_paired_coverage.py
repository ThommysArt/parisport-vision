import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from paired_coverage import paired


class PairedCoverageTest(unittest.TestCase):
    def test_rerank_both_models_including_unissued_and_domestic_labels(self):
        # One week. A missing prediction still requires seven of ten games.
        domestic = {"d": 10, "combined": [0.6, 0.2, 0.2], "outcome": 0, "y": 2}
        nba = {"day": 10, "p": [0.51, 0.49], "y": 1, "team": 2}
        club = {"day": 10, "p": [0.01, 0.01, 0.98], "y": 2, "team": [0.8, 0.1, 0.1]}
        rows = [domestic] * 6 + [nba, nba, club, {"day": 10, "y": 0}]
        with TemporaryDirectory() as folder:
            path = Path(folder) / "rows.json"
            path.write_text(json.dumps(rows))
            accuracy, gain = paired([path], draws=3)
        self.assertEqual(accuracy.tolist(), [1.0] * 3)
        for value in gain:
            self.assertAlmostEqual(value, 1 / 7)
