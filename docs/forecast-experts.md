# Does better event forecasting improve the winner pick?

The [latest player and event experiments](event-components.md) cover additional sources, all 38 question types and rare-event detection. The results below describe the earlier benchmark.

**The best offline run scored 69.25% at 85% coverage.** It got 1,137,458 of 1,642,600 questions right, 423,012 short of 95%. The winner subset scored 62.84% at its own 85% cutoff. The longest confidence-ranked prefix at or above 95% contained 51,569 verified questions, only 2.67% of the schedule. That cutoff was found after settlement.

We kept the [original 38 question types and selection rule](event-accuracy.md#how-to-read-the-score) across 135,817 fixtures from 2016 through 2026. A question predicts a result or a side of a threshold. Five football lines on the same total contribute five correlated decisions. The exact score, each statistic's numerical error and the fraction of fully correct fixtures have different meanings. These seasons have been examined in prior experiments. Treat these numbers as retrospective, including the 2026 breakdown.

## Expanded archive

We added 1,843 usable football summaries from the 2021–22 through 2023–24 seasons, mainly in Portugal and the Netherlands. This settled 5,652 additional player questions and completed 1,243 more fixtures. Earlier boxes can change which attacker is selected. The rows below share the updated inputs, including the new tennis receiver history. Each model ranks its own forecasts.

| Forecast | Correct at 85% | Accuracy | Winners correct out of 115,445 | All correct out of 94,622 fully verified fixtures |
| --- | ---: | ---: | ---: | ---: |
| Updated simulator | 1,127,416 | 68.64% | 71,911 | 941 |
| Adaptive blend | 1,137,458 | 69.25% | 72,544 | 1,440 |
| Joint scoring and result distribution on the blend | 1,136,917 | 69.21% | 72,472 | 1,455 |

The blend issued 1,781,815 forecasts. The first 1,642,600 had 1,523,463 verifiable outcomes. Extending the same ranking to 1,768,062 issued decisions yielded the required 1,642,600. Missing outcomes remain in the denominator. The 2026 subset alone scored 106,121 of 150,926 (70.31%) and 6,896 of 10,608 winners (65.01%) at 85% coverage.

| Group | Verified / scheduled | Accuracy at 85% |
| --- | ---: | ---: |
| All | 1,656,353 / 1,932,470 | 69.25% |
| ATP | 375,672 / 397,852 | 66.81% |
| WTA | 349,757 / 369,252 | 70.27% |
| NBA | 191,443 / 211,696 | 69.75% |
| Football | 739,481 / 953,670 | Insufficient coverage (77.54%) |
| All individual player tests | 836,503 / 1,086,536 | Insufficient coverage (76.99%) |

Player questions need 87,053 more verified answers to reach 85%. Football accounts for the largest gaps. Only 83,271 of 127,156 player goal questions and 66,450 of 127,156 player shot questions could be verified. No appearance or no recorded shot count leaves a missing observation. We never infer a zero.

| Mean absolute error on verified counts | Updated simulator | Blend |
| --- | ---: | ---: |
| Football total goals | 1.340 | 1.331 |
| Football player shots | 1.274 | 1.264 |
| NBA total points | 14.882 | 14.851 |
| NBA player points | 6.294 | 6.282 |
| ATP player aces | 2.929 | 2.895 |
| WTA player aces | 1.696 | 1.667 |

The separate exact set-count forecast got 16,234 of 26,014 ATP (62.40%) and 16,053 of 24,144 WTA (66.49%) right at 85% coverage. It uses the simulator's full set-score distribution. We exclude it from the pooled score to avoid duplicating best-of-three deciders.

## Event accuracy and the winner

For each completely verified fixture, remove the winner question and score every other question. Group by that fraction, then check the winner. This diagnostic can only run after matches finish.

| Fraction of other questions correct | Fixtures | Winner correct | Winner accuracy |
| --- | ---: | ---: | ---: |
| Under 60% | 28,306 | 14,931 | 52.75% |
| 60% to under 80% | 44,497 | 27,295 | 61.34% |
| 80% to under 100% | 20,178 | 15,012 | 74.40% |
| 100% | 1,641 | 1,440 | 87.75% |

For perfect event calls, the winner was correct on 526/553 ATP, 659/659 WTA, 191/324 football and 64/105 NBA fixtures. The sport mix changes across groups. Total goals, both teams scoring and attacker thresholds can all agree for a home win and an away win. Two NBA teams can both exceed their lines in either order. The association alone cannot establish that improving one event causes a better winner prediction.

A controlled training comparison on the original archive kept the network inputs, initialization, batches and optimizer identical. Training on results alone got 72,485 winners right. Adding event and count losses got 72,509. The change was +0.021 percentage points. The 95% interval from 1,000 paired resamples of whole UTC weeks was −0.058 to +0.108 points. Each draw reranked each model at 85% of the sampled fixtures. This evidence leaves the effect on winners uncertain.

## What the experiments changed

- **Context.** Football uses earlier passing, shot quality, possession, cards, formation changes, lineup continuity, rest, opponent history, season points and available pre-close market averages. NBA uses rotation continuity, minutes concentration, workload, style and opponents. Tennis uses prior serve and return form, rankings, surface, experience and round. Football and tennis histories advance after the whole date. NBA histories allow six hours for completion.
- **Shared network.** Each sport refits on earlier calendar years, retaining the simulator during warm-up. A 48-unit hidden layer with 15% dropout feeds result probabilities, event probabilities and standardized count corrections. Missing labels have no loss. The count loss uses Huber gradients. Football total probabilities decrease with the line. NBA mean team points sum to the mean game total.
- **Adaptive blend.** Combine simulation, logistic regression and the shared network. Earlier out-of-sample squared probability errors determine the weights per question. Separate estimates for disagreement, sparse inputs and confidence shrink toward the overall estimate, with a 0.8 annual decay. The audit reports joint misses, confident misses and each expert's contribution when omitted with other weights held proportional. Audits precede the final consistency corrections.
- **Joint distribution.** A second annual classifier assigns probability to combinations of winner and scoring outcomes seen during training. It sums over those combinations to recover each pick. It gained 15 completely correct fixtures while losing 541 decision hits and 72 winners. We retained it for comparison.
- **Selection limit.** The updated simulator, linear model, shared network, blend and joint model all missed 411,585 of the same verified decisions. Across these five outputs only 1,244,768 questions had any correct answer. Even with perfect hindsight, switching between these picks could reach at most 75.78% on the required 1,642,600. This bound applies only to selecting existing picks.

### Original archive comparisons

| Model | Correct at 85% | Winners correct at 85% |
| --- | ---: | ---: |
| Original simulator | 1,123,808 | 71,908 |
| Annual linear model with histories | 1,133,414 | 72,158 |
| Shared network | 1,133,735 | 72,509 |
| Adaptive blend | 1,135,552 | 72,538 |
| Blend with fourth expert | 1,135,589 | 72,537 |

The fourth expert used 384 shared play simulations for football and NBA and the updated ace simulation for tennis. The gain of 37 pooled hits came with one fewer correct winner. Using just the expanded football archive with the three-expert blend yielded 1,136,845 correct and 72,549 winners. Refitting on the updated tennis simulator then gained 613 more pooled hits while losing five winners.

### What reaches the app

Tennis now adjusts service ace rates using aces conceded per return point, sample size and court surface. Older packs retain the server estimate. On the original archive this reduced mean absolute ace error from 3.174 to 2.929 for ATP and 1.810 to 1.696 for WTA. Web and native show simulated win rates conditional on a selected footballer scoring, an NBA leader scoring 20+ or a tennis player serving 4+ aces. Football shares shots, cards and score state across a path. NBA shares possessions, fouls, pace and overtime. These are scenario estimates, conditional on participation, hidden with fewer than 40 qualifying paths.

The learned models run offline. No raw archives or fitted weights ship. Historical lineup continuity and season points are proxies. We lack consistent timestamped pre-match injury reports, confirmed lineups, odds movements and tracking data. Retrospectively inferred absences and target-match team sheets would contaminate pre-match inputs. Measuring generalization requires freezing predictions before fixtures outside the replay.

## Reproduction

Use the [original input preparation and data credits](event-accuracy.md#reproduction), including the optional scikit-learn dependency. For the expanded archive, run the following after populating the football cache and before building the football boxes. The league codes select the additional seasons.

```bash
python ml/event_archive.py --backfill 2023
python ml/event_archive.py --backfill 2022 --leagues por.1 ned.1
python ml/event_archive.py --backfill 2021 --leagues por.1 ned.1
```

Generate the four JSONL files and daily snapshots from this revision. Use a fresh private destination. Allow several GB of temporary storage. The optional fourth expert takes significantly longer.

```bash
PYTHON=python PATH_EXPERT=1 bash ml/run-experts.sh "$out" "$out/results"
```

Read `mix.json` for the blend and `joint.json` for the joint outcome experiment. Use `verified.accuracy` when available. `mix-details.json` includes the winner breakdown. The per-sport failure files include ranked misses, and the sum of `possible-*.txt` gives the selection bound. The paired interval uses the control and neural replays. The optional run adds shared play paths to football and NBA, with the current tennis simulator already in the blend.

The original comparison requires the archived simulator streams from `ae3139b` and matching snapshots. To replay the fourth tennis expert on those inputs, pass the updated tennis stream as a fourth file to `ml/expert_gate.py` for each tour. Compare only aligned fixtures, observations and player selection. Refreshing mutable data feeds can change the counts.
