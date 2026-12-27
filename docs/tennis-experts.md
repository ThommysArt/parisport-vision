# Tennis forecasts across three seasons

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

The comparison uses each season's pre-October profiles, entries beginning October 1, event ranks and earlier results from a seven-day window. Tournament start dates approximate match dates. Same-date rounds stay out of one another's feed. Retirements, short sets, walkovers and matches without usable profiles receive no score. The table compares the point ratings and shipped rows of the replay. The standard court benchmark omits event ranks and the recent tennis feed, so its numbers differ.
