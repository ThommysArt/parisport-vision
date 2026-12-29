# Predicting the result when experts disagree

## Recent finishing and pace

The [latest forecast](../packages/model/surprises.ts) got **4,900 of 9,232 pre-match results right (53.08%)**, correcting 55 earlier errors and introducing 46. Log loss fell from 0.974010 to 0.973604 and three-way Brier from 0.579944 to 0.579609. At [80% coverage](coverage.md), correct picks rose from 4,167 to 4,194 out of 7,386.

The new experts look for recent score margins that exceeded expectations, goals above shot pressure, and totals that departed from the pace implied by earlier games. A team that has been finishing unusually well can be overrated. Only earlier completed games with historical strength evidence contribute. Use five neutral prior observations, a 36-day half-life, and a cap of 0.15 on each log adjustment. Use the earlier expected margin when pressure is unavailable. The correction requires both team histories and a valid three-way book for the target game. It does not alter the unpriced goal model.

We compared short and long windows, home and away splits, league drift, second-half changes, unusual margins, disciplinary risk and additional handicap and total prices. In the ten extra divisions a booking-risk expert cost eight correct picks. In the original sample, using the new market correction on team-only predictions also hurt accuracy. Later periods informed selection.

| Check | Prior correct | Updated correct | Prior at 80% | Updated at 80% |
| --- | ---: | ---: | ---: | ---: |
| Monthly, 9,232 | 4,891 | 4,900 | 4,167 | 4,194 |
| Weekly, same schedule | 4,886 | 4,895 | 4,169 | 4,191 |
| Additional divisions, 8,981 | 4,364 | 4,374 | 3,675 | 3,679 |
| December 22–28, 43 new games | 19 | 19 | 16 | 16 |
| December 22–28, 70 new games in additional divisions | 36 | 34 | 31 | 31 |

The last two rows fit through December 21 and score a separate seven-day period with updated source files. For replication set the replay start to 2026-12-22 and end to 2026-12-29 exclusive. The new matches were inspected during development. Treat this as a short stress test.

Fit on 15,357 development fixtures with both team histories and valid opening prices. Run from the replay directory with updated shared modules and scripts.

```sh
node ml/domestic-replay.mjs --development --predictions | node ml/result-errors.mjs --fit-surprises | python ml/calibrate_surprises.py
node ml/domestic-replay.mjs --predictions | node ml/result-errors.mjs
```

## Earlier comparison at `d5d6e5b`


The headline now combines the [team forecast](draw-model.md) with a calibrated price forecast. In a retrospective replay covering **all 9,232 games** it picked 4,891 correctly (52.98%). The previous headline at `c3f32d0` picked 4,846 (52.49%). The updated team forecast alone picked 4,851. Adding the market corrected 292 misses and lost 252 correct picks. Seven-day refits gave 4,886 headline hits on the same fixtures.

## Where the change helps

The [monthly replay](football-model.md#monthly-replay) runs August 2024 through December 21, 2026. League, date, both teams and final scores must match across sources. The full result includes five games without acceptable prices, using team probabilities. It also retains 89 games with average ratings for teams missing at the cutoff. The following comparison covers the 9,227 with acceptable prices.

| Approach | Correct | Accuracy | Log loss | Three-way Brier |
| --- | ---: | ---: | ---: | ---: |
| Team model | 4,848 | 52.54% | 0.98192 | 0.58531 |
| Normalized opening prices | 4,872 | 52.80% | 0.97570 | 0.58077 |
| Calibrated prices | 4,882 | 52.91% | 0.97447 | 0.58022 |
| Combined | 4,888 | 52.97% | 0.97409 | 0.58000 |

- On 729 disagreements between team and price predictions, the combined forecast picked 270 correctly. The team forecast got 237 and the price forecast got 271. On 8,498 agreements the combined model gained seven correct picks. The six-pick gain over the price model could be noise.
- When all three team-model probabilities were below 45%, the combined model got 1,367 of 3,272 right, up from 1,338. It ranked a draw first in 25 games across the full sample, with eight correct. None of its full-schedule predictions reached 95% confidence.
- The team favorite finished with more red cards in 565 games. It won 174. The combined forecast got 209 results right in these games. Red cards and actual halftime and final scores are only used as labels in this analysis.

## Inputs and fallback

The replay uses Bet365 opening prices from Football-Data. Closing columns are excluded. The app uses a single DraftKings book from the ESPN schedule. Quoted markets, timestamps and coverage differ. For example, the frozen December 27 pack had quotes on only 123 of 248 games still ahead late that day across all competitions. The replay is a proxy for a fully covered feed. Native History freezes the actual first headline alongside its inputs and reports accuracy on all settled fixtures. Older records preserve the team forecast that was displayed then.

A supported, non-neutral domestic match needs three valid outcomes checked within 48 hours before kickoff. With missing, stale or invalid quotes, an edited squad, a finished or started fixture, or a hypothetical matchup, the team forecast takes over. The app uses the goal model independently for simulations and value estimates. Changing a slip price cannot change the headline. A team's probability in Markets can therefore differ from the combined result shown in Review.

The [combined result model](../packages/model/priceModel.ts) estimates two log contrasts. The first separates home and away. The second compares draw probability to the geometric mean of the win probabilities. The correction learns how the difference between team and market strength changes for close contests and heavy favorites. Its weight is negative near parity and capped at 0.22 for heavy favorites. The draw estimate also uses the strength gap and seasonal indicators. We fitted residuals with ridge regularization on 15,510 priced development matches using the earlier team model. We tested multiple specifications on later games and subsequently updated the team inputs. Treat the results as retrospective.

## Transfer check

We froze the combined specification and tested another ten divisions outside the app's original eleven using the same monthly protocol. This offline experiment applies the classifier to those leagues without adding them to the live feed. The 8,981 games included 16 team-only fallbacks.

| Model | Correct | Accuracy | Log loss |
| --- | ---: | ---: | ---: |
| Previous team model | 4,269 | 47.53% | 1.03759 |
| Updated team model | 4,256 | 47.39% | 1.03787 |
| Combined, with fallback | 4,364 | 48.59% | 1.02740 |

The update gained 95 picks over the previous release of the team model. The team adjustment alone lost 13. On the 8,965 priced games, the combined model and price model tied at 4,354 correct. The price model had slightly better log loss (1.02728 vs 1.02750).

To repeat, use the same CSV layout for E2, E3, EC, SC1, SC2, SC3, I2, SP2, F2 and D2. The transfer flag is restricted to evaluation. Run these commands in the [domestic replay directory](football-model.md#reproduce) with the current replay scripts. For coefficient fitting, use the team predictions from `c3f32d0` before the draw adjustment.

```sh
node ml/domestic-replay.mjs --transfer --predictions | node ml/result-errors.mjs
node ml/domestic-replay.mjs --weekly --predictions | node ml/result-errors.mjs
node ml/domestic-replay.mjs --development --predictions | node ml/result-errors.mjs --fit-combined | python ml/calibrate_combined.py
```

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
