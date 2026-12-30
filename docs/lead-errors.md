# How often a halftime lead disappears

In the [domestic replay](football-model.md), 3,727 pre-match favorites led at halftime. Of those leaders, **518 drew and 187 lost**. A forecast that treats both halves as independent Poisson scoring periods systematically underestimated both routes to a missed pick.

## Estimating the risk before kickoff

The [lead forecast](../packages/model/leadPaths.ts) takes two inputs, the home and away pre-match scoring rates. It assigns each side 45% of its expected goals in the first half, enumerates possible halftime scores, then evaluates the [conditional full-time model](halftime.md) for each. The actual halftime score, future cards and final result are only used during evaluation.

Each score's probability multiplies its home, draw and away chances at full time. Summing by the result at halftime gives a 3 × 3 table of joint probabilities. The row for a home halftime lead contains probabilities for a home win, draw and away win. The last two cells sum to the pre-match probability of a home lead slipping away. Dividing by the sum of the row answers a different question, how often the home team drops points **if it leads at halftime**. The away calculation uses the last row.

The calibration's total-goals feature saturates at six. Scores at or above that total with equal margins share a calculation. The grid retains tail mass, capping margins at 20 goals. In a local Node 26 replay, building one calibrated table took about 0.21 ms on average. Device timings can differ.

## What the comparison found

The comparison uses monthly pre-match forecasts from August 2024 through December 21, 2026. All 9,232 games contribute to pre-match accuracy and loss. Three had no halftime score, leaving 9,229 for lead diagnostics. The favorite is the top pick of the domestic forecast at revision `c3f32d0`. The timing model's coefficients were fitted on earlier matches, and the later period informed model selection. These results are retrospective.

| Diagnostic | Independent halves | Calibrated paths | Observed |
| --- | ---: | ---: | ---: |
| Favorites leading at halftime | 3,660.2 | 3,660.2 | 3,727 |
| Favorites leading then dropping points | 555.1 | 673.5 | 705 |
| Draws among the 3,727 leaders | 426.1 | 504.6 | 518 |
| Losses among the 3,727 leaders | 139.1 | 181.1 | 187 |

The first two rows sum probabilities across all evaluable fixtures. The last two sum conditional probabilities only where the favorite actually led. The counts estimate aggregate frequency. They do not measure how many individually correct calls the model made.

The Brier score for leading and dropping points fell from 0.07054 to 0.07027. Conditional on the favorite leading, it fell from 0.14947 to 0.14789. That conditional score improved both before August 2025 (0.15528 to 0.15306 across 1,543 leads) and from August 2025 onward (0.14537 to 0.14424 across 2,184 leads).

| Pre-match estimate of failure given a lead | Observed leads | Drew or lost | Observed failure rate |
| --- | ---: | ---: | ---: |
| Below 10% | 585 | 40 | 6.84% |
| 10% to below 20% | 1,478 | 231 | 15.63% |
| 20% to below 25% | 844 | 211 | 25.00% |
| At least 25% | 820 | 223 | 27.20% |

Summing the columns gives a separate pre-match result estimate. Across all games it reduced three-way log loss from 0.98285 to 0.98220 and Brier from 0.58589 to 0.58558 against the domestic team model. Both picked 4,846 of 9,232 correctly. The extra evidence helps quantify how a lead can unravel. It does not establish a top-pick accuracy gain.

We also tested team-specific corrections based on historical second-half goal differences while leading, trailing or level, adjusted for earlier opponent prices. A joint correction lost seven correct results across 9,232 games. It was excluded. Past comebacks alone were a weak basis for changing the favorite.

## After recalibrating the team model

The [revised draw model](../packages/model/drawModel.ts) changes some favorites. On the same schedule it selected a draw three times, so 9,226 games now have both a predicted favorite and a known halftime score. Among 3,741 leading favorites, 516 drew and 196 lost. Independent halves anticipated 551.4 failed leads in aggregate. Calibrated paths anticipated 669.1. The actual count was 712.

The conditional Brier score fell from 0.15023 to 0.14848 against independent halves. Where the pre-match estimate of failure given a lead was at least 25%, 226 of 827 leaders dropped points (27.33%). Where it was below 10%, 44 of 636 did (6.92%). The two risk groups were defined before kickoff.

Both pre-match forecasts scored 4,851 correct results across all 9,232 games. Log loss was slightly lower for paths (0.981805 versus 0.981837), while three-way Brier was slightly better for the revised team forecast (0.585246 versus 0.585324). That comparison supports using the paths for a distinct lead-risk estimate and retaining the team forecast for full-time markets.

## Reproduction

Run with the [monthly domestic replay inputs](football-model.md#monthly-replay). The commands below use the current team model. To reproduce the first comparison, generate the input predictions in a checkout of `c3f32d0` and pass those rows to the same lead replay.

```sh
node ml/domestic-replay.mjs --predictions | node ml/lead-replay.mjs
node --test packages/model/leadPaths.test.ts
```
