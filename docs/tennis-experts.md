# Tennis forecasts across three seasons

## Updated forecast for form and incomplete histories

The October–December 2024–26 replay has 2,047 eligible ATP and WTA singles matches. It uses pre-October profiles and rankings available at the tournament. The earlier point model produced 1,835 forecasts. The updated model makes 2,038 winner calls, including 203 based on ranks alone. Nine WTA matches lacked both a usable service comparison and paired ranks.

| Tour | Eligible | Predictions | Correct | Accuracy | Most confident 80% of eligible games |
| --- | ---: | ---: | ---: | ---: | ---: |
| ATP | 1,113 | 1,113 | 749 | 67.30% | 625/891 (70.15%) |
| WTA | 934 | 925 | 624 | 67.46% | 514/748 (68.72%) |

For the coverage check, rank each tour's forecasts by the larger of the two winner probabilities. Keep the highest ranked forecasts up to 80% of *all* eligible games, rounding up. None reached 95% confidence.

### Misses with two service profiles

Of 620 earlier misses, 292 were in the 657 games with a favorite below 60% confidence. Fourteen of 15 net recoveries occurred in this group. ATP improved most when recent results diverged (308 to 315 correct in 460 games). WTA recovered seven additional winners in 316 matches involving a player outside the top 100.

The ATP adjustment compares the two players' recent wins and losses and opponent-adjusted point ratings. The WTA adjustment compares recent opponent strength and log ranks beyond 100. Both models recalibrate the predicted service gap when either player ranks outside the top 100. The correction uses paired evidence and caps the adjustment at four percentage points. Retirements, walkovers and incomplete sets contribute no wins. Prior tournaments must have an earlier date and fall within the seven-day lookback.

| Tour | Same games | Career → updated correct | Brier | Log loss | Most confident 80% |
| --- | ---: | ---: | ---: | ---: | ---: |
| ATP | 1,064 | 704 → 710 | 0.21326 → 0.21202 | 0.61414 → 0.61123 | 591 → 593 / 852 |
| WTA | 771 | 511 → 520 | 0.21658 → 0.21363 | 0.62286 → 0.61525 | 424 → 426 / 617 |

The new model corrected 42 earlier misses and lost 27 earlier hits. Winner Brier and log loss fell in all six tour-seasons. Before the length correction below, WTA total games MAE rose slightly in each year, including from 4.97 to 4.98 games in 2026. ATP total MAE fell from 5.16 to 5.14 in 2026.

### WTA match length

The model expected a third set in 45.07% of the 771 matched WTA singles matches. Only 35.80% went that far. This inflated predicted game totals even when it picked the right winner. The new estimate lowers that expectation to 33.64%, holding both players' win probabilities fixed.

For each possible winner, multiply the conditional odds of needing three sets by 0.612 and renormalize the two score paths. The two opening sets are exchangeable under each service scenario. A split allocates half its mass to each opening order. Apply the same change to the simulated point, game, tiebreak and player statistics by resampling whole matches. Live scores and formats outside WTA best-of-three retain their original logic.

| Year | Matches | Mean absolute error in median games before → after | Third-set Brier before → after |
| --- | ---: | ---: | ---: |
| 2024 | 242 | 5.178 → 4.748 | 0.23432 → 0.21922 |
| 2025 | 243 | 5.086 → 4.868 | 0.24614 → 0.24927 |
| 2026 | 286 | 4.979 → 4.678 | 0.23595 → 0.22343 |
| Combined | 771 | 5.075 → 4.760 | 0.23865 → 0.23025 |

At 1,200 trials, 444 total estimates got closer, 303 got worse and 24 stayed even. Overall absolute error fell 6.2%. Third-set probability error rose in 2025. These comparisons use the same winner model and game IDs. The later samples informed the investigation.

Run `node ml/tennis-replay.mjs --length` for each annual checkout below and save the output as `length-YYYY.jsonl`. Feed the five 2019–23 exports to `python ml/calibrate_tennis_length.py` on standard input. The conditional logistic fit uses 980 matches with 332 deciding sets. The actual winner selects which conditional likelihood to fit during training only. At inference, evaluate both possible winners before mixing their paths.

### Winner estimates without service profiles

A separate logistic model estimates the first player's win probability from 0.81 times the log ratio of the second player's rank to the first player's rank. The log ratio is capped at ±3 because larger gaps have little training support. Requiring two distinct positive tour ranks avoids using tournament seeds as substitutes. Rank-only calls picked 39 of 49 ATP and 104 of 154 WTA winners correctly. Adding form, game margins or an indicator for the player with an existing profile failed to improve accuracy.

Only scheduled matches before the start qualify for this fallback. The app withholds set, point, ace and total projections when service evidence is missing. Live rankings may have different coverage from the historical event ranks. The comparison used archived data to test several alternatives and does not establish prospective accuracy.

### Refit and evaluate

In separate private annual checkouts with matching archives, use the commands below for each year from 2019 through 2026. Keep the exported files outside the repository. The replay's `--form` mode uses the deterministic match probability and exports one JSON line per eligible fixture. Use `--compare` for the slower simulation comparison of complete service profiles including total errors.

```sh
COURT_DATE="$season-12-24" python3 ml/courts.py
node ml/tennis-replay.mjs --form > "../form-$season.jsonl"
cat ../form-2019.jsonl ../form-202[0-3].jsonl | python3 ml/calibrate_tennis_form.py
```

The final command runs once after the development exports are available. The fitting script rejects dates outside October–December 2019–23. It fits tour-specific residuals on 1,650 ATP and 978 WTA matches. The pooled rank-only fit uses 215 separate games with insufficient service profiles and paired ranks. The earlier career model uses other historical development data through 2023. Later results informed model selection.

## Earlier comparison before the form adjustment

On 1,835 scored matches the prior point-rating model picked 1,207 winners and the updated model picked 1,215. Across both tours, 292 of the 620 remaining misses came from the 657 matches where the favorite had less than a 60% chance. The new model picked 205 of 239 winners above 80% confidence. Two forecasts reached 90%, both correct. None reached 95%.

These are historical development comparisons. We used the replays to compare models, choose the blends and reduce overconfidence. Outcomes cluster by player and tournament. A gain of eight picks is small and may reverse in future play.

| Tour and season | Scored | Prior correct | New correct | Prior Brier | New Brier |
| --- | ---: | ---: | ---: | ---: | ---: |
| ATP 2024 | 357 | 231 | 234 | 0.2192 | 0.2155 |
| ATP 2025 | 339 | 224 | 226 | 0.2131 | 0.2148 |
| ATP 2026 | 368 | 247 | 244 | 0.2099 | 0.2096 |
| WTA 2024 | 242 | 154 | 157 | 0.2137 | 0.2133 |
| WTA 2025 | 243 | 165 | 166 | 0.2088 | 0.2110 |
| WTA 2026 | 286 | 186 | 188 | 0.2294 | 0.2241 |

Lower Brier scores mean smaller probability errors. ATP lost three picks in 2026 and both tours had worse probability errors in 2025. Game-total mean absolute error also rose in 2026, from 5.11 to 5.16 games in ATP and 4.90 to 4.97 in WTA.

## Where the old approach struggled

The simulator used 1,200 seeded trials to estimate winner probabilities. For an even match, ordinary sampling variation alone gives about 1.4 percentage points of standard error. We isolated that variation by running the prior service strengths through the new deterministic set calculation. It picked 697 ATP and 504 WTA winners. Its average favorite probabilities of 68.3% and 67.2% exceeded observed accuracy of 65.5% and 65.4%. This motivated reducing the estimated service gap by 15% for models with opponent or career evidence. The revised mean probabilities were 66.1% and 65.6%.

Holding the set calculation fixed, the new and prior strength models disagreed on 57 ATP favorites and 19 WTA favorites. The new model won 32 and 13 of those comparisons respectively. Close decisions still account for much of the error. A ranking disagreement alone is weak evidence for automatically picking an upset.

## What changes in a match

- Two paired logistic models per tour combine age, tour rank, court experience, Elo and ace rates. Age slopes change at 23 and 30, and rank slopes change at 20 and 100. One model uses opponent-adjusted recent and surface point ratings. The other uses smoothed service and return points and a smoothed win record. Each compares the two players directly. Reversing them reverses the estimated gap.
- ATP averages the two career estimates and keeps 10% of the earlier point-rating estimate when available. WTA uses the career estimate based on adjusted points when its projected favorite agrees with paired ranks. Otherwise the earlier point model remains active. Directly averaging the two career models also hurt WTA in development.
- The career models require two usable profiles, both ranks, ages and a known surface. Without paired ranks the model can still use opponent ratings. ATP then gives them 90% weight and observed serving, returning and form 10%. The usual weights are 85% and 15%. A pack missing point ratings can still use the career model based on historical totals. Thin or incomplete inputs retain the Elo fallback described in [the court evaluation](court-evaluation.md).
- Given the adjusted pair of service probabilities, the app calculates deuce, tie-break, set and match paths for each of nine possible pairs of match-day form levels. Three levels per player match the simulated variation's first four moments. Each level persists across sets, preserving the possibility that a good day leads to a straight-sets win. Major deciding sets use ten-point tie-breaks. The app combines the paths to calculate match and exact set-score probabilities consistently. Live matches still simulate forward from the reported game score. Aces, breaks and game totals still use point trials.

## Reproduction

In a separate private data checkout with the court prerequisites installed, run the following for each annual snapshot. Each run regenerates local pack files. Provider revisions can change the results.

```sh
for season in 2024 2025 2026; do
  COURT_DATE="$season-12-24" python3 ml/courts.py
  node ml/tennis-replay.mjs --compare
done
python3 ml/fit-tennis-experts.py
node --test packages/model/tennisForecast.test.ts packages/model/courtModel.test.ts
```

The fit uses history from 2016, with 13,362 ATP and 12,290 WTA training pairs in 2018–23. It scores all players on the same tournament date before updating any rating. It uses the last available age in training and estimates age at match time in the app. A ridge penalty of 0.0004 applies to mean logistic loss. The coefficients in the app are rounded to three decimals.

The comparison uses each season's pre-October profiles, entries beginning October 1, event ranks and earlier results from a seven-day window. Tournament start dates approximate match dates. Same-date rounds stay out of one another's feed. Retirements, short sets, walkovers and matches without usable profiles receive no score. The earlier table compares the point ratings and career model rows of the replay. The standard court benchmark omits event ranks and the recent tennis feed, so its numbers differ.
