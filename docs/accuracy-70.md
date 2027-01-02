# Pre-match winner accuracy at 70% coverage

See the [event and player evaluation at 85% coverage](event-accuracy.md) for the current target. The winner comparison below uses an earlier schedule.

**The updated forecast got 9,220 of 13,937 picks right (66.15%).** The previous model got 9,162 (65.74%) on the same fixtures. Reaching 95% would require 13,241 correct picks, a gap of 4,021. The largest confidence-ranked group that achieved at least 95% accuracy contained 331 fixtures (315 correct), just 1.66% of the schedule.

We ranked the first pre-match outcome probabilities, taking one pick per game. Football draws count as a separate outcome. Ties keep input order. Each row selects 70% of all eligible games, rounded up, including unissued forecasts in the denominator. The pooled ranking sorts all six groups together. It can select a different mix of fixtures from the separate rankings.

| Sample | Eligible | Issued | Selected | Correct before | Correct now | Accuracy now | Needed for 95% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Domestic football | 9,232 | 9,232 | 6,463 | 3,781 | 3,781 | 58.50% | 6,140 |
| National teams | 3,212 | 3,207 | 2,249 | 1,560 | 1,568 | 69.72% | 2,137 |
| International clubs | 1,673 | 1,673 | 1,172 | 690 | 731 | 62.37% | 1,114 |
| NBA | 3,701 | 3,693 | 2,591 | 1,912 | 1,912 | 73.79% | 2,462 |
| ATP | 1,113 | 1,113 | 780 | 565 | 565 | 72.44% | 741 |
| WTA | 979 | 968 | 686 | 481 | 481 | 70.12% | 652 |
| Pooled ranking | 19,910 | 19,886 | 13,937 | 9,162 | 9,220 | 66.15% | 13,241 |

At 80% coverage the pooled count rose from 10,093 to 10,136 of 15,928 (63.37% to 63.64%). At 70%, mean confidence was 65.99% and the Brier score for whether the pick was correct improved from 0.20971 to 0.20881. A paired bootstrap with 1,000 resamples of whole Monday–Sunday weeks, reranking both versions each time, gave a descriptive 95% interval of +0.18 to +0.66 percentage points for the gain. This omits correlation between weeks and the effects of repeated model selection.

## Where the gap remains

- Across **all** issued picks, the updated model got 11,751 right, up from 11,701. Even perfect identification of its mistakes would cap accuracy at 84.32% for 13,937 picks. Even choosing retrospectively between the old and new picks on every fixture could supply only 11,845 correct answers. These bounds apply to these forecasts only.
- Of 4,717 selected misses, 1,746 were draws and 2,971 went to the opposite winner. No draw ranked first in the pooled selection. The price and team signals still leave a large number of similarly matched opponents. Even fixing every missed draw in this selection would leave 2,275 more errors to correct.
- Selecting by **predicted** confidence of at least 95% gave 87 correct picks out of 89, covering 0.45% of fixtures. Choosing the largest group that achieved 95% **after** observing results also falls far short of the coverage requirement. Neither measure establishes future performance.

## What changed in the data

Both runs use the [earlier replay windows](coverage.md#failure-analysis), including all 54 extended knockout games with verified regulation labels, full NBA opening coverage and the same tournament-date restrictions for singles. The December 30 refresh contains 45 more WTA games than the earlier report. Rebuilding the club archive through December 26 with the available frozen history and current feeds also produced two fewer baseline hits, and ATP produced one more. Compare the paired runs here directly. History on each device covers only its own settled football forecasts.

We checked 4,330 historical ESPN events. Matching supplied usable prices for 1,499 club and 1,772 national fixtures. Across all club games the new model corrected 93 errors and lost 60 correct picks. Three-way log loss fell from 0.97768 to 0.94649. Across rated national games it corrected 51 errors and lost 34 correct picks, lowering log loss from 0.84615 to 0.84187. The national gain varied by year. Among priced games in 2025 the model gained seven correct picks overall but lost four in that year's top 70% and log loss rose from 0.78595 to 0.78820.

## How the forecasts changed

Both clients already receive opening and current prices for some international games. The new [international forecast](../packages/model/priceModel.ts) uses one complete opening book. It normalizes the inverse prices and combines them with the independent team probabilities. Each outcome receives weight `opening ** (0.8 * 1.13) * team ** 0.2`, then all three weights are normalized. The power 1.13 comes from the earlier domestic calibration. The 80/20 split follows the NBA blend. We tested alternative weights on this replay, so this is a retrospective comparison. There is no home-specific offset for international or neutral fixtures.

The feed checks the opening fields of providers 100, 40 and 58 in that order. The latest listed quotes stay separate for slips. Missing or invalid books, unknown kickoff times flagged by the provider, refreshes older than two days, kickoff, completed matches and manual scenarios keep the team forecast. Opening prices never enter goal rates, training, or the simulation. The historical adapter verifies both team IDs, then matches on pool, UTC day and ordered names. It assumes the opening prices were available at a fresh lookup before kickoff. Live availability can differ. The app can also decline a game for missing ratings where the club replay uses its usual league-average fallback.

## Other experiments

We trained on 15,560 domestic matches from August 2020 through July 2024 and evaluated on the next 9,232. The inputs were team and headline probabilities, scoring rates, prior price coverage, rating availability, recent surprises and calendar features. The two selection models used earlier misses to predict when to trust the original winner. They changed only the ranking. The neural result averages eight two-layer networks with 32 and 16 hidden units. The ensemble averages the first four rows.

| Domestic model | Correct overall | Correct of 6,463 | Three-way log loss |
| --- | ---: | ---: | ---: |
| Existing headline | 4,900 | 3,781 | 0.973604 |
| Logistic regression | 4,894 | 3,773 | 0.973539 |
| Boosted trees | 4,864 | 3,751 | 0.976747 |
| Neural networks | 4,875 | 3,751 | 0.975466 |
| Ensemble | 4,891 | 3,771 | 0.973695 |
| Rank by estimated correctness | 4,900 | 3,758 | 0.973604 |
| Average that estimate with original confidence | 4,900 | 3,777 | 0.973604 |

A separate experiment averaging opening signals from multiple domestic books recovered nine net picks at 70% coverage but lost 16 overall. The client does not have the same set of books. Extra tennis service, workload and ranking features gave inconsistent changes between tours. A national-team rating that updated uncertainty after each game, with history extended to 1990, failed to beat the previous overall hit count. In the NBA replay, combining moneylines and point spreads in equal proportions raised correct picks by two on 3,682 priced games but lost one in the top 70% and increased log loss. We kept the existing forecasts in those comparisons.

## Reproduce

Use the [previous six-pool instructions](coverage.md#reproduction) to create the baseline exports with this revision. Use the same input files for both runs. Keep all caches and row exports outside source control. The historical prices require the matching [global schedules](../ml/archive.py) and provider access. The first call downloads missing opening records. Pass `--offline` on subsequent runs to require the frozen cache.

```sh
python ml/international_openings.py "$out/international" > "$out/world.json"
node ml/international-replay.mjs INT "$out/world.json" < "$out/national.json" > "$out/national-priced.json"
node ml/international-replay.mjs CLUB "$out/world.json" < "$out/clubs.json" > "$out/clubs-priced.json"
for suffix in "" "-priced"; do
  node ml/coverage.mjs --coverage 70 "$out/domestic.json" "$out/national$suffix.json" "$out/clubs$suffix.json" "$out/nba.json" "$out/ATP.json" "$out/WTA.json"
done
```

The default remains 80% for earlier reports. `selected` always describes the requested slice. `longestAt95` counts the largest confidence-ranked prefix that achieved 95% observed accuracy. `reached` checks whether any such prefix meets the minimum size. `at95` separately scores predictions issued at 95% confidence or higher. These are historical diagnostics. A future confidence threshold cannot guarantee a fixed coverage or accuracy.

The optional [domestic experiment](../ml/compare_domestic.py) additionally requires scikit-learn 1.10.0. It fits in memory and writes no production weights.

```sh
node ml/domestic-replay.mjs --development --predictions | node ml/result-errors.mjs --halftime > "$out/dev.json"
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python ml/compare_domestic.py "$out/dev.json" "$out/domestic.json"
```

For the paired interval, rerun the six-file comparison with the priced outputs. The [bootstrap](../ml/paired_coverage.py) rereads the original team probabilities saved alongside the international forecasts.

```sh
python ml/paired_coverage.py "$out/domestic.json" "$out/national-priced.json" "$out/clubs-priced.json" "$out/nba.json" "$out/ATP.json" "$out/WTA.json"
```
