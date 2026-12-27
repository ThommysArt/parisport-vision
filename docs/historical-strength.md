# Domestic strength from earlier opponents

Repeated strong performances against weak opponents can exaggerate a team's form. An injury, transfer or tactical change may affect expectations before it appears in the scoreline. We can capture part of that information by measuring how previous opponents were priced and how those expectations changed over time.

## From earlier prices to scoring rates

The [CSV parser](../packages/model/fit.ts) accepts completed games with consistent scores and results. The [historical model](../packages/model/historicalStrength.ts) takes the log ratio of away to home decimal prices and, separately, under to over 2.5. A proportional bookmaker margin cancels in each ratio. It requires a complete result market from one source with implied probabilities summing to 0.99–1.25. It tries the average first, then the older average, Bet365 and Pinnacle. Totals can be missing. It ignores closing columns and excludes neutral games from updates.

- Each division maintains separate strength and scoring pace ratings. After each completed match, subtract the estimated venue effect and team strength difference from the historical log ratio. Move the two teams in opposite directions by 35% of this residual. For totals, subtract the league and both team pace ratings. Move the two teams together by 15% of this residual.
- League venue and pace estimates update at 1% per observation. Clubs appearing after the first year of history or returning after an absence exceeding a year start at −0.48 strength. The model learns each rating relative to the opposition.
- At forecast time, both sides need at least three prior observations. Weight grows to full support at eight, fades after 120 days and vanishes at 180. Totals have a separate support check. The entire adjustment switches off if the forecast date is at or before the last observation in the fitted history. The effect of venue disappears at neutral sites.
- The result model combines the previous goal-rate difference with the strength difference. The inferred gap for the same strength advantage shrinks as pace increases. The pace model accounts for the square of the adjusted gap, which prevents runaway total goals when one team is much stronger. The combined rates then enter the shared score grid, including its low-score correction.

The model can use older packs without these observations. As new completed rows arrive, it learns from those games. A sparse refresh with an unchanged score preserves the stored observations. A corrected score replaces the old row and its measurements.

## What changed

We compared the same forecasts with and without the historical adjustment, keeping all other adjustments identical. Dates and eligibility follow the [domestic replay](football-model.md).

| Schedule and available history | Correct of 9,232 | Accuracy | 1X2 log loss |
| --- | ---: | ---: | ---: |
| Monthly, no prices | 4,795 | 51.94% | 0.985989 |
| Monthly, prices since July 1 only | 4,833 | 52.35% | 0.982329 |
| Monthly, all earlier seasons | 4,846 | 52.49% | 0.982850 |
| Seven days, no prices | 4,787 | 51.85% | 0.983642 |
| Seven days, all earlier seasons | 4,845 | 52.48% | 0.980072 |

The monthly model used the expert on 8,886 matches, with full strength support on 8,386. It changed 528 picks, correcting 214 misses and losing 163 previously correct calls. The remaining 151 changes switched between losing picks. Results varied across divisions. The Netherlands gained 14 correct picks, the English Championship 12 and the Premier League 10. Scotland lost seven. Log loss fell in ten divisions, with Portugal the exception. Restricting observations to the current season improved log loss a little further but yielded 13 fewer correct outcomes.

A paired weekly cluster calculation gives an approximate 95% interval of +0.16 to +0.95 percentage points for the incremental accuracy change. Weeks may be correlated. The replay has been inspected during development and these variants share games. Treat these numbers as retrospective diagnostics.

## Reproduce

Follow the [domestic replay setup](football-model.md) for a disposable directory with Football-Data seasons 1516–2627. Run each comparison there. Include `--predictions` to obtain individual records keyed by division, day, home and away. For the coefficient audit, run the final pipeline from the repository root with the ML Python environment.

```sh
(cd "$replay" && node ml/domestic-replay.mjs --no-history-prices)
(cd "$replay" && node ml/domestic-replay.mjs --season-prices)
(cd "$replay" && node ml/domestic-replay.mjs)
(cd "$replay" && node ml/domestic-replay.mjs --weekly --no-history-prices)
(cd "$replay" && node ml/domestic-replay.mjs --weekly)
(cd "$replay" && node ml/domestic-replay.mjs --fit-history) | python ml/calibrate_history.py
```

Early experiments compared adaptation speeds, multiple rating windows, venue effects, nonlinear strength and a pace interaction on August 2018 through July 2023 records. Checks through July 2024 favored the pace interaction among those variants. The deployed coefficients use rounded exploratory estimates. The audit refits on 18,348 eligible forecasts from the earlier period with the final support rules and context offsets. It estimates pace by Poisson loss on total goals and strength by three-way log loss. It prints estimates for comparison and leaves client weights unchanged.
