# Forecasts at the break

The new [team scoring adjustment](draw-model.md) changes the rates supplied to this model. The same 9,229-game test with those rates gave 5,710 correct at halftime (61.87%) against 5,680 for independent halves. That is 11 fewer correct forecasts than the earlier calibration below, with lower log loss (0.80799). Of 676 at or above 95% confidence, 659 were correct (97.49%, 7.32% coverage). All these tests use the observed score at halftime. The combined pre-match result model never enters this calculation.

## Earlier comparison at `c3f32d0`

In the [domestic replay](football-model.md), 705 pre-match favorites led at halftime and failed to win. A one-goal lead means different things for a heavy favorite and an underdog. The **Halftime scenarios** comparison in Simulate gives a full-time forecast for six common scores. At minute 45 it also evaluates the user’s selected score. The comparison uses the pre-match rates and that score alone. Red cards, pressure, fatigue and scoring overrides remain part of the separate path simulation.

The [halftime model](../packages/model/halftime.ts) starts with independent Poisson scores over the remaining 55% of expected goals. It adds these goals to the observed score and sums the resulting home, draw and away probabilities. A second model fits two corrections, one for relative win odds and another for draws. Features include the lead, the strength gap, total scoring pace and their interactions. Reversing team order reverses the win odds and preserves draw probability. The deployed model caps the lead feature at two goals and the total feature at six. The score calculation retains the full lead.

## Evaluation

We fitted on 15,526 domestic forecasts with valid halftime scores from August 2020 through July 2024. The later comparison covers 9,229 of 9,232 games from August 2024 through December 21, 2026. Three lacked halftime scores. The pre-match inputs are frozen monthly. Each conditional model sees the same observed halftime score. Final results are labels. Several specifications were compared on the later period, so these results can overstate future performance.

| At halftime | Correct | Accuracy | Log loss |
| --- | ---: | ---: | ---: |
| Independent remaining goals | 5,685/9,229 | 61.60% | 0.81235 |
| Calibrated comparison | 5,721/9,229 | 61.99% | 0.80834 |
| Level at the break | 1,580/3,600 | 43.89% | 1.03466 |
| Pre-match favorite ahead | 3,022/3,727 | 81.08% | 0.53833 |
| Pre-match favorite trailing | 1,119/1,902 | 58.83% | 0.90907 |

Among 667 halftime forecasts at or above 95% confidence, 651 were right (97.60%, Wilson interval 96.14–98.52%). That group covers 7.23% of games. In 634 of those the favorite already led. The independent model reached that threshold in 877 games and picked 845 correctly (96.35%). Coverage fell with calibration. Neither figure measures pre-match accuracy.

With the [domestic replay inputs](football-model.md#monthly-replay), run the fitting and evaluation steps separately.

```sh
node ml/domestic-replay.mjs --predictions --development | python ml/calibrate_halftime.py
node ml/domestic-replay.mjs --predictions | node ml/halftime-replay.mjs
```
