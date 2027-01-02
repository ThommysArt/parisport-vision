# Match, team and player accuracy at 85% coverage

The [latest player and event experiments](event-components.md) cover additional sources, all 38 question types and rare-event detection. The results below describe the earlier benchmark.

The [follow-up experiments](forecast-experts.md) extend this benchmark with additional player records, opponent-adjusted aces, joint training and a breakdown of winner accuracy by event accuracy. The results below use the original archive and simulator at commit `ae3139b`.

**The 95% target is unmet.** The simulator got 1,123,808 of 1,642,600 questions right (68.42%). The best offline experiment got 1,133,414 right (69.00%). It needed 427,056 more correct predictions. Even if we could pick the correct answers first after seeing the results, that run has only 1,136,488 correct answers in total. Changing the confidence cutoff alone cannot close this gap.

The replay covers 135,817 fixtures and 1,932,470 questions. The 38 rows below include 1,086,536 individual player questions. The unit is a single result, event or threshold decision. Each fixture contributes 15 football, 16 basketball or 13 tennis questions. Related lines such as five thresholds on the same goal total are correlated and give that total extra weight. Exact count errors and fully correct fixtures appear separately. A correct over/under call can still be several points off.

As a diagnostic, we checked if **any** of the simulator, half blend, direct classifier or classifier with player histories answered each question correctly. Even choosing among those predictions with knowledge of the result gives 1,229,383 correct answers. That bounds this particular selection strategy at 74.84% over 1,642,600 questions. New forecasts can exceed that bound.

## How to read the score

We rank issued predictions by pre-match confidence, keeping input order for ties. For binary questions a probability of 0.5 selects yes. A tied result vector picks its first maximum. Draws count as a third result in football. A test is verified when both a prediction and a matching observation exist. Every missing forecast and every missing observation stays in the coverage denominator. Blank accuracy means too few verified tests.

The minimum is the ceiling of 85% of **all** questions, requiring 1,560,470 correct calls. Of 1,774,489 issued forecasts the first 1,642,600 contained just 1,525,515 verified answers. Their 69.84% accuracy has insufficient coverage. We keep the original order and extend the prefix until it contains 1,642,600 verified answers, which took 1,766,388 issued forecasts. The end of that prefix depends on how many outcomes become available. It is a retrospective measurement. Each row or model ranks independently, so equally sized selections can contain different tests.

The simulator's longest prefix with at least 95% accuracy contained 12,241 verified tests (0.63% of the schedule). This is a retrospective search over cutoffs. The 65,266 verified forecasts marked at least 95% confident included 60,676 correct answers (92.97%). Choosing only one high-confidence question per game would give 90.52% at 85% fixture coverage and would discard the other questions.

## Simulator results

| Group | Tests | Issued | Verified | Coverage | Correct at 85% | Accuracy at 85% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All questions | 1,932,470 | 1,774,489 | 1,650,701 | 85.42% | 1,123,808 / 1,642,600 | 68.42% |
| ATP | 397,852 | 392,223 | 375,672 | 94.43% | 220,601 / 338,175 | 65.23% |
| WTA | 369,252 | 364,650 | 349,757 | 94.72% | 216,050 / 313,865 | 68.84% |
| Football | 953,670 | 817,845 | 733,829 | 76.95% | — | — |
| NBA | 211,696 | 199,771 | 191,443 | 90.43% | 125,058 / 179,942 | 69.50% |
| Player questions | 1,086,536 | 943,010 | 830,851 | 76.47% | — | — |
| Winners | 135,817 | 133,851 | 131,683 | 96.96% | 71,908 / 115,445 | 62.29% |

The player subset needs 923,556 verified tests. We lack forecasts for 143,526, and 112,159 issued forecasts lack a matching observation. That leaves a gap of 92,705 to the coverage threshold. Football player shots and shots on target account for much of the missing data. An unused substitute, missing sheet or provider change leaves the observation unresolved.

Only 93,379 fixtures had all questions verified. The simulator got every answer right on 875 of those (0.94%). The classifier with player histories got 1,519 fully correct (1.63%). With 13 to 16 questions per game even one mistake puts a game below 95% accuracy.

| Tour | Fixtures | All verified | All correct |
| --- | ---: | ---: | ---: |
| ATP | 30,604 | 28,758 | 295 |
| WTA | 28,404 | 26,825 | 332 |
| Football | 63,578 | 27,284 | 178 |
| NBA | 13,231 | 10,512 | 70 |

## Individual questions

Accuracy at 85% refers to the categorical pick. For counts, MAE is the average absolute error in the original unit. Bias is the average predicted count minus the observed count. Exact is the fraction where rounding the predicted mean gives the observed count. These three diagnostics use all verified counts. For example, the NBA total missed by 14.88 points on average. Only 261 of 12,470 rounded totals were exact.

Football player lines are 0.5 goals, assists and shots on target, and 1.5 shots. NBA lines are 224.5 total points, 111.5 team points, 25.5 team assists, 12.5 team threes, 19.5 player points, 4.5 assists, 5.5 rebounds and 1.5 threes. Tennis uses 22.5 total games, 140.5 points and 11.5 games per player for best-of-three, or 38.5 games, 240.5 points and 18.5 games per player for best-of-five. Both formats use 3.5 aces, 2.5 double faults and 2.5 breaks. All lines predict strictly above or below the stated value.

| Question | Tests | Verified | All verified accuracy | Accuracy at 85% | MAE | Bias | Exact |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ATP winner | 30,604 | 29,056 | 64.44% | 65.96% | — | — | — |
| ATP deciding set | 30,604 | 29,056 | 66.84% | 67.47% | — | — | — |
| ATP tie-break | 30,604 | 29,056 | 59.05% | 59.98% | — | — | — |
| ATP total games | 30,604 | 29,056 | 52.72% | 52.93% | 5.79 | 1.28 | 3.35% |
| ATP total points | 30,604 | 28,763 | 52.06% | 52.34% | 38.81 | 9.58 | 0.63% |
| ATP player games | 61,208 | 58,112 | 67.01% | 68.73% | 3.26 | 0.64 | 13.12% |
| ATP player aces | 61,208 | 57,526 | 72.85% | 74.97% | 3.17 | 0.31 | 10.68% |
| ATP player double faults | 61,208 | 57,526 | 63.29% | 64.58% | 1.70 | 0.16 | 18.56% |
| ATP player breaks | 61,208 | 57,521 | 64.56% | 66.07% | 1.38 | -0.13 | 21.60% |
| WTA winner | 28,404 | 26,997 | 65.30% | 66.96% | — | — | — |
| WTA deciding set | 28,404 | 26,997 | 66.31% | 66.49% | — | — | — |
| WTA tie-break | 28,404 | 26,997 | 77.34% | 78.03% | — | — | — |
| WTA total games | 28,404 | 26,997 | 56.47% | 57.66% | 5.15 | 1.18 | 3.57% |
| WTA total points | 28,404 | 26,825 | 49.77% | 49.83% | 36.55 | 9.73 | 0.61% |
| WTA player games | 56,808 | 53,994 | 67.22% | 69.02% | 3.08 | 0.59 | 15.47% |
| WTA player aces | 56,808 | 53,650 | 73.93% | 76.13% | 1.81 | 0.20 | 18.44% |
| WTA player double faults | 56,808 | 53,650 | 66.26% | 67.97% | 1.93 | 0.22 | 16.49% |
| WTA player breaks | 56,808 | 53,650 | 71.68% | 73.71% | 1.63 | 0.11 | 19.11% |
| Football winner | 63,578 | 62,909 | 53.25% | 55.85% | — | — | — |
| Football Goals 0.5 | 63,578 | 62,855 | 92.69% | 93.40% | 1.34 | -0.03 | 23.16% |
| Football Goals 1.5 | 63,578 | 62,855 | 74.91% | 76.57% | 1.34 | -0.03 | 23.16% |
| Football Goals 2.5 | 63,578 | 62,855 | 56.41% | 57.34% | 1.34 | -0.03 | 23.16% |
| Football Goals 3.5 | 63,578 | 62,855 | 70.22% | 72.45% | 1.34 | -0.03 | 23.16% |
| Football Goals 4.5 | 63,578 | 62,855 | 84.92% | 86.80% | 1.34 | -0.03 | 23.16% |
| Football Both teams score | 63,578 | 62,855 | 54.38% | 55.03% | — | — | — |
| Football player goals | 127,156 | 83,428 | 75.40% | — | 0.43 | 0.03 | 71.75% |
| Football player assists | 127,156 | 83,428 | 87.80% | — | 0.23 | 0.01 | 87.43% |
| Football player shots | 127,156 | 63,467 | 63.90% | — | 1.27 | -0.08 | 24.16% |
| Football player shots on target | 127,156 | 63,467 | 60.14% | — | 0.74 | -0.01 | 36.88% |
| NBA winner | 13,231 | 12,721 | 66.24% | 67.93% | — | — | — |
| NBA total points | 13,231 | 12,470 | 65.08% | 66.97% | 14.88 | 0.82 | 2.09% |
| NBA team points | 26,462 | 24,940 | 65.39% | 66.84% | 9.17 | 0.41 | 3.54% |
| NBA team assists | 26,462 | 24,940 | 65.57% | 67.12% | 3.80 | -0.08 | 8.60% |
| NBA team threes | 26,462 | 24,940 | 66.39% | 67.88% | 2.86 | -0.07 | 10.97% |
| NBA player points | 26,462 | 22,858 | 69.24% | 69.43% | 6.29 | -0.11 | 5.05% |
| NBA player assists | 26,462 | 22,858 | 72.77% | 73.13% | 2.04 | -0.17 | 16.62% |
| NBA player rebounds | 26,462 | 22,858 | 74.32% | 74.69% | 2.16 | 0.05 | 15.10% |
| NBA player threes | 26,462 | 22,858 | 69.05% | 69.27% | 1.19 | -0.04 | 28.17% |

For the exact number of sets, sum both winners' paths to each possible length and choose the most likely length. The mean is a separate estimate. This check stays outside the pooled score to avoid duplicating a best-of-three deciding set.

| Set count | Tests | Verified | All verified accuracy | Accuracy at 85% | MAE | Bias | Rounded exact |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| ATP | 30,604 | 29,056 | 59.85% | 62.42% | 0.51 | 0.04 | 58.23% |
| WTA | 28,404 | 26,997 | 66.31% | 66.49% | 0.45 | 0.03 | 66.31% |

## League coverage

League codes follow the input archives. Winner accuracy uses only the winner questions in each league.

| League | All questions | Verified | Coverage | All at 85% | Winners at 85% |
| --- | ---: | ---: | ---: | ---: | ---: |
| ATP | 397,852 | 375,672 | 94.43% | 65.23% | 65.96% |
| WTA | 369,252 | 349,757 | 94.72% | 68.84% | 66.96% |
| E0 | 62,250 | 58,168 | 93.44% | 72.83% | 56.60% |
| SP1 | 62,745 | 57,880 | 92.25% | 73.04% | 55.29% |
| D1 | 50,085 | 46,207 | 92.26% | 72.64% | 54.14% |
| I1 | 62,565 | 57,484 | 91.88% | 73.26% | 57.78% |
| F1 | 56,895 | 52,367 | 92.04% | 72.26% | 53.12% |
| P1 | 50,580 | 36,487 | 72.14% | — | 58.32% |
| N1 | 49,350 | 35,992 | 72.93% | — | 57.24% |
| B1 | 45,180 | 32,056 | 70.95% | — | 53.22% |
| T1 | 55,365 | 39,918 | 72.10% | — | 54.62% |
| SC0 | 36,750 | 25,894 | 70.46% | — | 56.41% |
| E1 | 90,735 | 84,392 | 93.01% | 72.57% | 48.00% |
| INT | 161,265 | 102,165 | 63.35% | — | 62.41% |
| CLUB | 169,905 | 104,819 | 61.69% | — | 53.98% |
| NBA | 211,696 | 191,443 | 90.43% | 69.50% | 67.93% |

## Offline model comparisons

Each annual logistic regression learns one event from all pre-match event probabilities and means, plus earlier league indicators where applicable. Fits use only earlier calendar years. The half blend averages these probabilities with the simulator. The direct version uses the fitted probabilities whenever training is possible. Count means are unchanged. The table compares independently ranked selections from the same set of questions.

| Run | Pooled correct at 85% | Accuracy | Remaining gap | Winners at 85% | All player hits / 830,851 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Simulator | 1,123,808 | 68.42% | 436,662 | 62.29% | 584,480 |
| Half classifier | 1,129,487 | 68.76% | 430,983 | 62.33% | 586,351 |
| Direct classifier | 1,130,386 | 68.82% | 430,084 | 62.32% | 586,713 |
| Add tennis history | 1,133,244 | 68.99% | 427,226 | 62.53% | 589,341 |
| Add team and player histories | 1,133,414 | 69.00% | 427,056 | 62.50% | 589,465 |

Changes in correct calls relative to the simulator across **all** verified questions in each sport follow.

| Run | ATP | WTA | Football | NBA |
| --- | ---: | ---: | ---: | ---: |
| Half classifier | +2,071 | +1,965 | +1,471 | +174 |
| Direct classifier | +2,824 | +2,562 | +1,403 | -231 |
| Add tennis history | +4,668 | +3,576 | +1,403 | -231 |
| Add team and player histories | +4,668 | +3,576 | +1,491 | -88 |

At 85% coverage the annual model trained on winner probabilities and league alone got 71,894 of 115,445 winners correct. Using pre-match event estimates raised that to 71,948. Adding tennis history raised it to 72,184. These are counts at equal coverage. The set of selected matches can change.

The tennis extension includes surface, format, ranks, Elo and up to 30 earlier appearances. It tracks aces, double faults and break points faced per service point by each player and their opponents. Adding these features to the direct classifier gained 993 ATP and 875 WTA ace calls. It lost 26 calls on total games across both tours and 58 on WTA total points.

Adding football and NBA history raised the pooled result by another 170 hits while reducing correct winner picks by 26 at 85% coverage. Across all verified tests, football player shots gained 204 correct calls and both teams scoring lost 120. NBA team threes gained 138, while player threes lost 43.

The additional football and NBA inputs include prior player minutes, production per 90 or 36 minutes and opponent production against each team. Missing football minutes use a 75-minute estimate. The player subset still falls short of 85% verification. These experiments retain the original set of unanswered tests. They do not ship fitted weights. The app uses the simulator changes below. The annual models need separate validation on new fixtures and feature availability checks before deployment.

We also compared 179,168 decisions from September 2025 onward, selecting 85% of matched and settled cases separately per question and side. The simulator got 126,780 correct, logistic regression 127,265, boosted trees 127,239, the two-layer neural network 127,149 and the blend 127,350. For winners alone the neural network got 8,821 right against 8,823 for the simulator. The split uses a different eligibility rule and cannot demonstrate full coverage.

## What changed

**Tennis.** Rebuild the service and return profiles, surface splits, point ratings, Elo, age and experience before the first record on each date. Rankings come from the tournament file. A player with one or two observations keeps that history. A ranked player with none can use earlier tour averages when both ranks and the serve priors are available. The app marks this assumption. A date-specific lookup never falls through to the current player pack. Tournament dates cannot establish the order of rounds, so the entire date stays out of the input. The short feed contains earlier dates within seven days.

The 2016–18 ATP sample with profiles on both sides predicted deciding sets in 45.6% of 6,204 best-of-three matches. Only 37.0% reached one. We reweighted complete paths by the number of sets conceded, preserving each winner's probability. The factors per set conceded are 0.70 for ATP best-of-three and 0.63 for best-of-five. WTA uses 0.57 for 2019–23 and the existing 0.612 calibration from 2024. The estimates for players without a prior profile use 0.48 for ATP and 0.43 for WTA. These are development choices based on early data. Simulations before 2019 omit length calibration. Replays before 2024 omit the later career, point-gap and form fits.

On 20,288 comparable ATP matches from 2019 onwards, mean absolute error in total games fell from 5.96 to 5.65. On 11,122 comparable WTA matches in 2019–23 it fell from 5.37 to 5.01. Ranking 85% of paired, verified examples within each question gained 2,009 ATP calls and 2,373 WTA calls across categories. ATP break predictions lost 33. Those paired comparisons exclude missing outcomes and measure the effect of the change only.

**NBA.** Fit a scoring ridge before each season using accumulated earlier observations, with 2014–15 and early 2015–16 for training only. Leave six hours after tip-off before a game enters any schedule. Withhold later margin corrections before October 2023. Opening odds are available for a subset of seasons. The archive has no historical injury feed or quarter scores. Empty quarter arrays use the simulator's neutral quarter shares. The replay scores final totals and team and player stats, with no quarter claims.

Select each team's rotation leader from five games using points and assists. Simulate points, assists, rebounds and made threes from up to 15 prior team games. In 22,858 paired verified appearances, ranking the most confident 85% separately by stat added 422 correct points calls, 254 assists, 383 rebounds and 311 threes. Average absolute points error fell from 6.56 to 6.29. The comparison holds the identified player fixed. In the app, a missing game log leaves the shorter history in use.

**Football.** Fit the goal model monthly from earlier results in each pool. The specialist windows begin in January 2024 for national teams, August 2024 for domestic leagues and August 2025 for international clubs. Earlier games use a separate monthly team fit to avoid applying later specialist weights. The replay cannot reconstruct the app's complete team news and lineup context. It selects one attacker per side from up to 12 earlier games using goals, assists, minutes and shots when available. International teams get a 365-day window and clubs 155 days. The app uses its first candidate, including lineup and career information when available, and saves the original probabilities before kickoff. The scorer line in the app uses that candidate's goal share. The offline goal estimate uses rolling appearances. Treat this as a historical test of the available signals.

The fixture crosswalk uses home and away calendars to identify historical team names. It does not use outcomes. The scoring join requires the same date, ordered teams, source and player. Missing stat fields, missing boxes, unconfirmed appearances and missing forecasts earn no hits. The 54 extra regulation-only knockout labels contribute to winner scoring alone. App History tracks football on the current device. Court events are evaluated by the offline tools.

## Reproduction

Use the [local data setup](local-data.md), the [six-pool replay inputs](coverage.md#reproduction) and the [international opening archive](accuracy-70.md#reproduce). The December 2026 run uses the December 27 club pack, the domestic and national cutoffs in the replay scripts, and December 30 court files. The sources end on different dates. Coverage is limited to the named archives and windows. Repeated comparisons on these seasons make these retrospective results. Refreshing a mutable source can change the counts.

Player data comes from [Tennis My Life](https://stats.tennismylife.org/data/), [sportsdataverse NBA releases](https://github.com/sportsdataverse/sportsdataverse-data/releases), ESPN match summaries and the [Transfermarkt player archive](https://www.kaggle.com/datasets/davidcariboo/player-scores). The optional evaluation also uses [11footy, November 10 release](https://github.com/fm-devlab/11footy-dataset/releases/tag/11footy-2026-11-10), credited to 11footy under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The local script extracts and aligns player match counts for evaluation. No raw archives or weights derived from 11footy ship with the app.

Run from the repository root in Bash. Set `out` to a private working directory containing the dated inputs below, including `players.zip` and the unpacked `11footy.db`. Allow time and disk space for the optional summary archive. The event simulations use 1,200 draws per match. Use a fresh directory for each experiment.

```bash
set -eo pipefail
export COURT_DATE=2026-12-30
for tour in ATP WTA; do
  python ml/tennis_history.py "$tour" | tee "$out/$tour.daily" | node ml/tennis-walk.mjs "$tour" > "$out/$tour.jsonl"
done
python ml/event_boxes.py nba .court-cache > "$out/nba-box.json"
NBA_OPENINGS="$out/openings.json" node ml/nba-experts.mjs --events < "$out/nba-box.json" > "$out/NBA.jsonl"

node ml/football-history.mjs > "$out/prior.json"
node ml/domestic-replay.mjs --predictions --events | node ml/result-errors.mjs --halftime > "$out/dom.json"
node ml/national-replay.mjs --predictions --events --all < "$out/nations.json" | node ml/international-replay.mjs INT "$out/world.json" > "$out/nat.json"
python ml/club_regulation.py | node ml/club-replay.mjs --predictions --events --regulation | node ml/international-replay.mjs CLUB "$out/world.json" > "$out/club.json"
fixtures=("$out"/{prior,dom,nat,club}.json)
python ml/event_archive.py
python ml/event_boxes.py appearances "$out/players.zip" "${fixtures[@]}" > "$out/appearances.json"
python ml/event_boxes.py football "$out/appearances.json" "${fixtures[@]}" > "$out/football-box.json"
python ml/football-sheets.py "$out/11footy.db" "${fixtures[@]}" > "$out/footy.json"
FOOTBALL_SHEETS="$out/footy.json" node ml/football-events.mjs "$out/football-box.json" "${fixtures[@]}" > "$out/Football.jsonl"
node --max-old-space-size=4608 ml/event-coverage.mjs "$out"/{ATP,WTA,Football,NBA}.jsonl > "$out/events.json"
```

Omit the 11footy extraction and leave `FOOTBALL_SHEETS` unset to use only the other archives. The run reported here skipped redundant ESPN downloads already covered by 11footy. Exact reproduction requires the same provider snapshots. Use `--short-log` alongside `--events` for the five-game NBA comparison.

The optional experiments require NumPy and scikit-learn 1.10.0. The annual experiment leaves early forecasts unchanged until it has 500 prior settled examples with every class represented. The separate September 2025 comparison prints paired counts for the simulator, logistic regression, boosted trees, a two-layer neural network and a blend. It compares 85% of matched, settled rows for each question. Its denominator differs from the full coverage test.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
for sport in ATP WTA Football NBA; do
  python ml/stack_events.py < "$out/$sport.jsonl" > "$out/annual-$sport.jsonl"
  python ml/stack_events.py --direct < "$out/$sport.jsonl" > "$out/direct-$sport.jsonl"
  python ml/stack_events.py --direct --winner-only < "$out/$sport.jsonl" > "$out/only-$sport.jsonl"
  args=(--team-history)
  if [[ "$sport" == ATP || "$sport" == WTA ]]; then
    args=(--tennis-history "$out/$sport.daily")
  fi
  python ml/stack_events.py --direct "${args[@]}" < "$out/$sport.jsonl" > "$out/context-$sport.jsonl"
  python ml/compare_events.py "$out/$sport.jsonl"
  # Sum the four diagnostic counts to bound selection among these models.
  python ml/event_agreement.py "$out/$sport.jsonl" "$out"/{annual,direct,context}-"$sport.jsonl"
done
for run in annual direct only context; do
  node --max-old-space-size=4608 ml/event-coverage.mjs "$out/$run"-{ATP,WTA,Football,NBA}.jsonl > "$out/$run.json"
done
node --max-old-space-size=4608 ml/event-coverage.mjs "$out"/context-{ATP,WTA}.jsonl "$out"/direct-{Football,NBA}.jsonl > "$out/tennis-only.json"
```
