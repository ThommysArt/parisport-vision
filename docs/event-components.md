# Player histories and event forecasts

**The best offline replay scored 70.92% at 85% coverage.** It got 1,164,962 decisions right. The 95% target requires 1,560,470, a gap of 395,508. Player forecasts now clear 85% verification as a group. All four sports also clear that bar individually. The four football player rows still fall short.

We kept the [same test schedule and scoring rule](event-accuracy.md#how-to-read-the-score) for 135,817 fixtures from 2016 through 2026. A correct answer means a match result or a side of a threshold. Five football lines share one goal total. Predictions for a player require that player's appearance. Missing forecasts and outcomes stay in the coverage denominator. Each group ranks independently.

| Group | Verified / scheduled | Verified share | Correct at 85% | Accuracy at 85% |
| --- | ---: | ---: | ---: | ---: |
| All questions | 1,752,211 / 1,932,470 | 90.67% | 1,164,962 / 1,642,600 | 70.92% |
| Individual players | 929,347 / 1,086,536 | 85.53% | 664,441 / 923,556 | 71.94% |
| Winners | 132,200 / 135,817 | 97.34% | 72,797 / 115,445 | 63.06% |
| ATP | 379,234 / 397,852 | 95.32% | 227,492 / 338,175 | 67.27% |
| WTA | 353,535 / 369,252 | 95.74% | 221,775 / 313,865 | 70.66% |
| Football | 823,635 / 953,670 | 86.36% | 587,752 / 810,620 | 72.51% |
| NBA | 195,807 / 211,696 | 92.49% | 126,109 / 179,942 | 70.08% |

Of 1,876,314 forecasts issued, the first 1,642,600 by confidence had 1,529,097 verified answers. Extending that ranking to 1,762,382 issued forecasts supplied the required 1,642,600 verified answers. The stopping point depends on which observations eventually arrived. In the 2026 subset alone, the model scored 107,857/150,926 (71.46%) and 6,904/10,608 winners (65.08%) at the same coverage. These seasons have been used for model development.

Among verified forecasts marked at least 95% confident, 50,438/52,890 were right (95.36%). The longest ranked prefix achieving 95% in hindsight contained 70,541 verified answers, just 3.65% of all tests. Even choosing a correct answer whenever any of the last three variants below supplied one would give 1,245,519 hits, or at most 75.83% at the requested coverage. This bound applies only to those variants.

## Which changes helped?

| Replay | Verified | Correct at 85% | Accuracy | Winner hits at 85% | Completely correct fixtures |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Previous blend](forecast-experts.md) | 1,656,353 | 1,137,458 | 69.25% | 72,544 | 1,440 / 94,622 |
| Expanded inputs and updated player choice | 1,740,507 | 1,160,512 | 70.65% | 72,584 | 1,637 / 108,683 |
| Add event components | 1,740,507 | 1,162,432 | 70.77% | 72,584 | 1,718 / 108,683 |
| Add short-history forecasts | 1,752,211 | 1,164,638 | 70.90% | 72,765 | 1,743 / 109,083 |
| Short-history model with probability recalibration | 1,752,211 | 1,163,669 | 70.84% | 72,765 | 1,988 / 109,083 |
| Short-history model with boosted trees | 1,752,211 | 1,164,962 | 70.92% | 72,797 | 1,821 / 109,083 |

The earlier comparison had 836,503 verified player forecasts (76.99%). The new run verifies 92,844 more. Changes to the selected attackers, available labels and confidence ranking account for part of the improvement. The matched component comparison adds 1,920 hits at unchanged coverage. On the final set of questions the trees add 324 correct calls, including a gain of 32 on the independently ranked winner test. Generic recalibration loses 969 calls even though it produces the most fully correct fixtures.

### Where forecasts fail

- **Rare events.** The tree model missed every one of 6,149 WTA tie-breaks and 9,147 WTA deciding sets. It detected only three of 11,122 football player assists. The apparent 77.52% accuracy on tie-breaks equals the always-no baseline. WTA total games and total points also trail their majority baselines.
- **Counts.** Rounding the mean gave the exact football goal total 14,676/62,855 times (23.35%), the exact NBA point total 251/12,470 times (2.01%) and the exact WTA game total 1,245/27,348 times (4.55%). The separate set-count distribution got 16,350/26,014 ATP (62.85%) and 16,104/24,144 WTA (66.70%) at 85% coverage. It stays outside the pooled score to avoid duplicating best-of-three deciders.
- **Individual players.** The component blend gained 524 ATP double-fault hits and 392 football shots-on-target hits on all matching verified questions. It lost 38 ATP player-game hits and 14 NBA team-three hits. Each football player question has 127,156 scheduled tests and needs 108,083 verified. Even with the additional boxes, the goal and assist rows are each 11,766 short and each shot row is 12,602 short.
- **Winners.** On fully verified fixtures, winner accuracy was 52.68% when fewer than 60% of the other questions were correct, 59.98% at 60% to under 80%, 71.15% at 80% to under 100%, and 84.74% (1,821/2,149) when every other call was right. This grouping uses settled outcomes. Getting total points, player lines and goals right still leaves room for either side to win.

## All 38 question types

Accuracy at 85% ranks each row independently. A dash there means too few verified questions. The remaining columns use all verified answers. MAE measures the absolute count error in the original units. The hit change isolates the component blend against the same expanded archive before adding short-history estimates. A positive change means more correct decisions. Recall counts actual positive outcomes predicted as positive at 50%, including the first listed tennis player for a winner question. AUC measures the probability of ranking a random positive above a random negative, giving ties half credit. A value of 0.5 means chance ranking. The last column subtracts the number of hits from always picking the more frequent class in hindsight. Vector winners have no binary metrics.

| Question | Verified | Accuracy | At 85% | MAE | Hit change | Recall | AUC | Hits above majority |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ATP winner | 29,335 | 65.73% | 67.55% | — | +0 | 67.14% | 0.722 | 4,347 |
| ATP deciding set | 29,371 | 66.97% | 67.71% | — | +1 | 0.04% | 0.583 | -8 |
| ATP tie-break | 29,371 | 61.67% | 63.01% | — | -21 | 23.90% | 0.609 | 465 |
| ATP total games | 29,371 | 55.23% | 55.89% | 5.62 | -22 | 37.35% | 0.566 | 78 |
| ATP total points | 29,007 | 54.06% | 54.19% | 37.63 | +82 | 55.66% | 0.554 | 415 |
| ATP player games | 58,742 | 67.61% | 69.67% | 3.23 | -38 | 88.23% | 0.691 | 2,555 |
| ATP player aces | 58,014 | 75.61% | 78.19% | 2.88 | +135 | 86.61% | 0.814 | 5,929 |
| ATP player double faults | 58,014 | 64.67% | 66.21% | 1.65 | +524 | 61.93% | 0.702 | 8,328 |
| ATP player breaks | 58,009 | 66.46% | 68.07% | 1.34 | +72 | 64.78% | 0.728 | 9,095 |
| WTA winner | 27,235 | 66.14% | 67.88% | — | +0 | 69.88% | 0.723 | 3,812 |
| WTA deciding set | 27,348 | 66.55% | 66.57% | — | +0 | 0.00% | 0.530 | 0 |
| WTA tie-break | 27,348 | 77.52% | 78.06% | — | +0 | 0.00% | 0.551 | 0 |
| WTA total games | 27,348 | 60.19% | 61.77% | 4.97 | -1 | 8.30% | 0.543 | -569 |
| WTA total points | 27,080 | 53.70% | 53.99% | 35.13 | +39 | 34.71% | 0.541 | -338 |
| WTA player games | 54,696 | 68.05% | 70.05% | 3.08 | +18 | 85.21% | 0.712 | 3,284 |
| WTA player aces | 54,160 | 76.90% | 79.78% | 1.65 | +21 | 47.65% | 0.809 | 3,767 |
| WTA player double faults | 54,160 | 66.90% | 68.62% | 1.89 | +158 | 83.97% | 0.697 | 2,804 |
| WTA player breaks | 54,160 | 72.17% | 74.41% | 1.59 | +29 | 93.20% | 0.701 | 1,198 |
| Football winner | 62,909 | 53.60% | 56.23% | — | +0 | — | — | — |
| Football Goals 0.5 | 62,855 | 92.69% | 93.46% | 1.33 | +0 | 99.78% | 0.602 | -102 |
| Football Goals 1.5 | 62,855 | 75.21% | 76.74% | 1.33 | -3 | 99.31% | 0.593 | -165 |
| Football Goals 2.5 | 62,855 | 56.85% | 57.95% | 1.33 | +54 | 59.28% | 0.596 | 3,151 |
| Football Goals 3.5 | 62,855 | 70.51% | 72.73% | 1.33 | +3 | 5.40% | 0.607 | 188 |
| Football Goals 4.5 | 62,855 | 84.98% | 86.86% | 1.33 | +3 | 1.21% | 0.623 | -7 |
| Football Both teams score | 62,855 | 55.17% | 55.72% | — | +12 | 60.38% | 0.570 | 2,992 |
| Football player goals | 96,317 | 77.95% | — | 0.38 | +75 | 7.31% | 0.692 | 292 |
| Football player assists | 96,317 | 88.45% | — | 0.22 | -2 | 0.03% | 0.644 | -5 |
| Football player shots | 95,481 | 66.94% | — | 1.20 | +309 | 73.71% | 0.731 | 13,666 |
| Football player shots on target | 95,481 | 64.11% | — | 0.69 | +392 | 64.43% | 0.699 | 12,060 |
| NBA winner | 12,721 | 65.98% | 68.03% | — | +0 | — | — | — |
| NBA total points | 12,470 | 65.86% | 67.14% | 14.84 | +3 | 64.11% | 0.713 | 1,388 |
| NBA team points | 24,940 | 65.45% | 66.96% | 9.15 | -2 | 64.65% | 0.713 | 3,492 |
| NBA team assists | 24,940 | 65.96% | 67.57% | 3.76 | -9 | 55.84% | 0.710 | 2,533 |
| NBA team threes | 24,940 | 67.14% | 68.87% | 2.82 | -14 | 55.37% | 0.726 | 2,301 |
| NBA player points | 23,949 | 69.06% | 70.13% | 6.28 | +33 | 81.69% | 0.733 | 2,167 |
| NBA player assists | 23,949 | 72.73% | 74.07% | 2.05 | +2 | 80.66% | 0.791 | 3,560 |
| NBA player rebounds | 23,949 | 74.29% | 75.71% | 2.16 | +5 | 66.37% | 0.810 | 4,899 |
| NBA player threes | 23,949 | 68.61% | 69.85% | 1.18 | +19 | 77.52% | 0.749 | 3,359 |

## Inputs and safeguards

- **Football.** The [pannadata Opta archive](https://github.com/peteowen1/pannadata) supplies dated fixtures and player boxes alongside 11footy, ESPN and Transfermarkt. Join on competition, date and ordered teams. Include an August–December 2015 warm-up. Of 53,689 accepted boxes, 51,792 had scores on the replay schedule. Require at least 11 distinct participants per side, plausible team minutes and shot or touch coverage. Sparse action fields in these boxes count as zero. Team totals can differ from attributed goals, including own goals. We found 4,161 team rows with fewer credited goals and three with more. We did not filter on final scores. An absent player stays unverified.
- **Player choice.** Select an attacker from up to 12 past boxes, weighting the last four games and most recent minutes. Choose the provider using earlier coverage and keep that provider's player identifier for settlement. Estimate attempts from box touches and recent volume, shots on target from attempt quality, and goals from finishing. Use passing, chance creation, defensive actions, opponent volume and minutes as additional features. These inputs are proxies for expected playing time and opportunities.
- **NBA.** Match [NocturneBear's regular season archive](https://github.com/NocturneBear/NBA-Data-2010-2024) to earlier ESPN rows by date, team and normalized player name. Use ESPN alone on an ambiguous or missing match. The secondary archive contributed data for 20,077 of 26,462 team slots. Allow six hours for games to finish. Use up to 15 prior games within 100 days. Estimate two-point, three-point and free-throw opportunities and conversion separately. Add starting rate, minutes, usage, turnovers, fouls, rebounding and team pace.
- **Tennis.** Combine service and return profiles, court history, recent opponent pressure and earlier [Tennis Abstract Match Charting Project](https://github.com/JeffSackmann/tennis_MatchChartingProject) winners, errors, returns and rally lengths. Prior chart coverage reached 55,243 of 61,208 ATP and 50,294 of 56,808 WTA player slots. Estimate service points including deuce loops, first-serve misses, double faults, aces and the opponent's failed holds. Freeze all profiles for a tournament date before adding that date's outcomes. Tournament dates cannot establish round-by-round timing. The archives do not establish when volunteer charts were published.
- **Learning.** Fit regularized corrections to count and probability errors on earlier calendar years, pooling corresponding sides. Require 500 earlier observed examples. Estimate a separate weight per line and output from earlier squared errors, with 0.85 annual decay. Enforce decreasing football total probabilities and sum NBA team point means. The component blend preserves match-result forecasts. On an earlier archive with 1,725,623 verified questions, applying raw component corrections to winners lost 123 calls. Short-history estimates use [Tennis My Life](https://stats.tennismylife.org/data/) 2014–15 matches by format, surface and rank gap or the selected NBA leader's earlier logs shrunk toward three games of prior information. Correct fallback bias from completed years. Missing ranks get separate treatment. A tennis winner with neither rank available gets no cohort prediction.
- **Alternatives.** Test regularized log-odds calibration for each non-winner line. Separately fit shallow boosted trees on earlier probability errors, then learn their weight from previously issued forecasts. The trees can also adjust match probabilities. Both variants keep the same questions and observed outcomes.

## App behavior and limits

Web and native History now show how many actual occurrences the model detected, alongside accuracy and count errors. For football assists the app mixes Poisson rates over a gamma distribution with shape three to allow for variation in teammate finishing. The count mean stays fixed. On 23,432 historical player-assist questions from 2024 onward in the earlier archive, this increased correct calls from 20,807 to 20,817 and reduced mean squared probability error from 0.09908 to 0.09872. Applying a similar adjustment to all stats hurt shots.

These experiments reuse seasons examined during development. Provider joins can miss name changes, and historical data may have been revised. The replay lacks reliably timestamped injuries, confirmed starters, substitutions planned before kickoff and market movements. The next independent check requires saving forecasts, player identities, available feeds and timestamps before new fixtures. The historical results do not establish live reliability.

## Reproduction

Follow the [input preparation and credits](event-accuracy.md#reproduction) and [additional football backfill](forecast-experts.md#reproduction). Include the 11footy database and sheets, NBA player box files and both tennis daily snapshots. Keep the same COURT_CACHE throughout. Use a fresh private output directory on a filesystem with room for several GB of temporary files.

```bash
.venv/bin/python -m pip install -r ml/requirements.txt scikit-learn==1.10.0 duckdb==2.0.1
export PYTHON=.venv/bin/python
bash ml/run-experts.sh "$out" "$out/results"
bash ml/run-phases.sh "$out" "$out/results" "$out/providers" "$out/components"
```

The runner fetches 13 files into the private provider cache and compares their hashes with [the input manifest](../ml/phase-snapshot.json). A warning means the mutable downloads have changed. Reuse matching snapshots of all inputs for exact comparisons. Observe provider terms, including the Match Charting Project's CC BY-NC-SA 4.0 and 11footy's CC BY-NC 4.0. No provider archives or trained parameters ship with the app.

Read the base, blend, final, calibrated and trees JSON files in the components directory. The trees report contains the best pooled run. Sum the four possible-*.txt counts for the hindsight bound. Each corresponding details report includes the 2026 subset and winner breakdown. Per-fixture streams retain the intermediate estimates in the order documented by the sport branches in [phase_model.py](../ml/phase_model.py).
