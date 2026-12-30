# Forecasts at the break

In **Simulate → HT**, compare the full-time probabilities for the selected halftime score with other common scorelines. The score is a hypothetical input before kickoff. The replay below supplies the observed halftime score, so it measures a different task from predicting the winner before kickoff.

## Latest result

With the [finishing and pace adjustment](result-errors.md), 5,741 of 9,229 halftime forecasts were correct (62.21%). Log loss was 0.80376 and three-way Brier 0.47243. At 95% confidence or above, 680 of 696 were correct, covering 7.54% of fixtures. The additional divisions scored 5,430 of 8,981. The weekly refit scored 5,739, eight fewer than the earlier weekly result. This comparison uses the score at halftime and is separate from the pre-match objective.

## Adding the pre-match forecast at `d5d6e5b`

The comparison starts with the [team scoring adjustment](draw-model.md) and the score-based calibration described below. If a [combined forecast](result-errors.md) is available before kickoff, take the log ratio of combined to team probability for each outcome. Add 0.83 times half the difference between home and away log ratios to the win contrast. Add 0.16 times the difference between the draw log ratio and the average of the two others to the draw contrast. Normalize all three probabilities together. Matching forecasts leave the model unchanged.

Only the pre-match comparison uses that additional information in the app. Once a game starts the comparison falls back to team rates and the chosen score. It never uses live odds. Red cards, pressure, fatigue and scoring overrides affect the separate path simulation. The lead-risk calculation in Review also stays independent of market prices for that game.

The two new coefficients minimize penalized log loss across 13,568 games from August 2020 through December 2023. The upstream models used development data through July 2024. The replay pairs frozen pre-match estimates with halftime scores from August 2024 through December 21, 2026. Three matches lacked a halftime score. We tested several specifications in this period, so these results are retrospective.

| Halftime comparison | Games | Correct before → after | Log loss before → after | Brier before → after |
| --- | ---: | ---: | ---: | ---: |
| Monthly refit | 9,229 | 5,710 → 5,738 | 0.80799 → 0.80395 | 0.47474 → 0.47252 |
| Level at halftime | 3,600 | 1,570 → 1,595 | 1.03355 → 1.02972 | 0.62551 → 0.62299 |
| Weekly refit | 9,229 | 5,731 → 5,747 | 0.80623 → 0.80383 | 0.47373 → 0.47244 |
| Ten additional divisions | 8,981 | 5,375 → 5,418 | 0.84628 → 0.84005 | 0.50004 → 0.49616 |

The monthly comparison corrected 200 misses and gave up 172 correct calls. Of the 28 net gains, nine came after 0–0 and 16 after other ties. Accuracy was **62.17%** across all 9,229. At or above 95% confidence the model got 681 of 697 correct (97.70%, 7.55% coverage). In the additional divisions it got 373 of 380 correct at that threshold (98.16%, 4.23% coverage).

To reproduce with the [result replay inputs](result-errors.md), use the same CSV and package layout. Add `--weekly` or `--transfer` to the last domestic replay command for the other evaluations. Omit the middle stage to evaluate the team-only comparison.

```sh
node ml/domestic-replay.mjs --predictions --development | node ml/result-errors.mjs --halftime | node ml/halftime-replay.mjs --fit-prices | python ml/calibrate_halftime_prices.py
node ml/domestic-replay.mjs --predictions | node ml/result-errors.mjs --halftime | node ml/halftime-replay.mjs
```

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
