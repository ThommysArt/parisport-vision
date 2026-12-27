# What a second football forecast adds

In 9,227 league games with usable opening prices, the revised team model got 4,843 winners or draws right. A separate price model got 4,882 right. All 39 extra correct picks came from 710 fixtures where their top choices differed. **Even the stronger forecast in that group missed 443 times.** Disagreement is a reason to take uncertainty seriously.

The app shows both forecasts in Review for supported domestic games with a complete pre-match result book checked within 48 hours. A message identifies conflicting picks. The price model uses provider quotes only. The team model uses [earlier matches](historical-strength.md), including historical prices, and excludes the current book. Changing a slip price cannot change either prediction. The team model continues to drive scenarios and goal markets. Feeding the prices into the value estimate would count the same evidence twice.

## Matched evaluation

Use the [domestic monthly replay](football-model.md#monthly-replay) from August 2024 through 21 December 2026. Join the two forecasts by competition, date and both teams, and check that scores match. Five of 9,232 games lacked acceptable opening prices. As in the monthly replay, 89 games used a league-average fallback for missing ratings. With both teams rated, the price model got 4,837 of 9,138 right and the team model got 4,802.

| Approach | Correct | Accuracy | Log loss | Three-way Brier |
| --- | ---: | ---: | ---: | ---: |
| Revised team model | 4,843 | 52.49% | 0.98293 | 0.58596 |
| Normalized opening prices | 4,872 | 52.80% | 0.97570 | 0.58077 |
| Calibrated prices | 4,882 | 52.91% | 0.97447 | 0.58022 |

The replay uses Bet365 opening prices from Football-Data. It excludes closing columns. The app receives the latest available DraftKings prices from ESPN. The sources and timing differ. Native History freezes the two predictions on the first observation and compares only settled games with both predictions present. Older records and matches first observed without prices stay out of the paired comparison. The app needs that prospective check before assuming the historical difference will transfer.

## Failure analysis

- The team model expected about 4,363 misses from the sum of one minus the largest probability. It made 4,384. The number of misses is close to what its own probabilities imply. This does not establish a ceiling.
- With no team-model outcome above or equal to 45%, the team model got 1,299 of 3,169 right and calibrated prices got 1,329. Close contests accounted for 1,870 team-model misses.
- Of 9,224 fixtures with both card counts, the team model's favorite finished with more red cards in 576. Only 174 of those favorites won. These are final totals. The timing and circumstances of each dismissal are unknown. Neither forecast uses future cards.
- The calibrated model ranked draws first in only 19 matches. The team model missed 2,343 draws. Neither model solves draw prediction by ranking the draw first more often.
- No price forecast reached 95% confidence. Comparing only the highest probabilities changes the population. It cannot establish 95% accuracy across the fixture list.

## Calibration and reproduction

Normalize the three reciprocal decimal prices to sum to one. Raise the resulting shares to 1.13, multiply the home and draw weights by exp(−0.05) and exp(0.04) respectively, then normalize again. These rounded coefficients minimize log loss on 15,510 usable matches from August 2020 through July 2024. Calibration reduced development log loss from 0.97429 to 0.97320 but cost 15 correct top picks. The improvement over uncalibrated prices in the later sample is small.

Use the same disposable directory as the [football model replay](football-model.md). Leave all provider files and derived results outside Git. The development export refuses fixtures from August 2024 onward.

```sh
cp ml/result-errors.mjs "$replay/ml/"
cd "$replay"
node ml/domestic-replay.mjs --predictions | node ml/result-errors.mjs
node ml/domestic-replay.mjs --predictions --development | node ml/result-errors.mjs --fit-data > opening.json
python - <<'PY'
import json
import numpy as np
from scipy.optimize import minimize
from scipy.special import log_softmax
a = np.array(json.load(open("opening.json")))
x, y = np.log(a[:, :3]), a[:, 3].astype(int)
def loss(w):
    logits = w[0] * x + [w[1], w[2], 0]
    return -log_softmax(logits, axis=1)[np.arange(len(y)), y].sum()
print(minimize(loss, [1., 0., 0.]).x)
PY
```
