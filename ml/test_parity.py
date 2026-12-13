"""Check the actual mobile inference implementation against SciPy on every game."""

import json
import subprocess
from pathlib import Path
from unittest import TestCase

import numpy as np
from scipy.stats import poisson, skellam


class TestParity(TestCase):
    def test_mobile_forecasts(self):
        snapshot = json.loads(Path("packages/model/snapshot.json").read_text())
        output = subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                """
            import {forecast} from './packages/model/index.ts'
            import data from './packages/model/snapshot.json' with {type:'json'}
            console.log(JSON.stringify(data.fixtures.map(f=>forecast(data.leagues[f.league],f.home,f.away))))
        """,
            ]
        )
        actual = json.loads(output)
        for f, m in zip(snapshot["fixtures"], actual, strict=True):
            model = snapshot["leagues"][f["league"]]
            h, a = model["teams"][f["home"]], model["teams"][f["away"]]
            u, v = np.exp(np.array(model["base"]) + [h[0] + a[1], a[0] + h[1]])
            np.testing.assert_allclose(
                m["result"],
                [skellam.sf(0, u, v), skellam.pmf(0, u, v), skellam.cdf(-1, u, v)],
                rtol=1e-10,
            )
            np.testing.assert_allclose(
                m["goals"], poisson.sf(np.arange(5), u + v), rtol=1e-10
            )
            np.testing.assert_allclose(
                m["margin"], skellam.sf(2 - np.arange(5), u, v), rtol=1e-10
            )
