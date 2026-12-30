import json
from pathlib import Path
import subprocess
import sys
import tempfile
from unittest import TestCase


class TestArchivedOpenings(TestCase):
    def test_expanded_export_reuses_the_original_sample(self):
        rows = [
            {"id": "1", "cold": False, "p": [0.6, 0.4]},
            {"id": "2", "cold": True, "p": [0.5, 0.5]},
            {"id": "3", "p": None},
        ]
        stored = {"1": [["40", ["a", "-120", None], ["b", "+100", None]]],
                  "2": [], "3": [], "4": []}
        script = Path(__file__).with_name("nba-openings.py")
        with tempfile.TemporaryDirectory() as folder:
            cache = Path(folder) / "prices.json"
            cache.write_text(json.dumps(stored))

            def replay(*options):
                return json.loads(subprocess.check_output(
                    [sys.executable, script, "--reuse", cache, *options],
                    input=json.dumps(rows), text=True,
                ))

            self.assertEqual(replay(), {"1": stored["1"]})
            self.assertEqual(replay("--all"), {"1": stored["1"], "2": []})
