# NBA winner and margin replay

## Full opening-line replay

Across the same 3,701 fixtures we requested every available opening line for the 3,693 games with a forecast. The expanded run found 3,674 valid moneyline pairs and eight paired spreads. Eleven games kept the team estimate. Eight exhibitions still had no forecast.

| Input coverage | Correct overall | Correct in the most confident 80% of 3,701 | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Team estimates | 2,519 | 2,096 / 2,961 | 0.20599 | 0.59832 |
| Seeded price sample | 2,526 | 2,107 / 2,961 | 0.20481 | 0.59547 |
| All available openings | 2,533 | 2,124 / 2,961 | 0.20176 | 0.58809 |

Of 2,684 newly priced games, the fixed blend reversed 277 team picks, recovering 142 misses and losing 135 earlier hits. The full-history group gained 12 net and sparse histories lost five. The top 80% reached 71.73%. All six forecasts at 95% confidence or higher were correct. Only 0.16% of fixtures qualified.

Extra prices helped the 2023 and 2024 seasons by 11 and nine winners, and cost 13 in 2025. Brier and log loss fell in all three seasons. An opening-only rule with a team fallback got 2,516 right. Giving teams 30% weight got 2,525 and slightly lower Brier (0.20170). We retained 20% team weight because the alternatives traded off accuracy across seasons. These comparisons use archived openings. Live availability varies.

## Seeded sample and coverage

The archive has 3,701 completed events from October 2023 through September 2026. **2,107 of the 2,961 most confident picks were correct (71.16%)**. That denominator covers at least 80% of all events, including eight All-Star exhibitions without enough team history to issue a forecast. The selected games needed 2,813 hits to reach 95%. At 95% confidence or above, five of seven picks were correct.

The replay now requires at least six hours between a historical tip-off and the predicted tip-off. The archive lacks final-buzzer timestamps. Using all earlier starts could let overlapping games enter opponent ratings. Replaying all three variants with the same six-hour cutoff gives the following paired comparison. Each row ranks the same 3,504 fixtures by its own pregame confidence.

| Forecast | Correct | Correct at 80% coverage | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Prior matchup model | 2,387 | 1,990 / 2,804 | 0.20533 | 0.59689 |
| Season and disagreement correction | 2,395 | 1,995 / 2,804 | 0.20524 | 0.59661 |
| Plus eligible opening lines | 2,402 | 2,005 / 2,804 | 0.20400 | 0.59361 |

The schedule model also recovered 189 early-season games with sparse box scores, getting 124 right. It uses the schedule ensemble only when its history checks pass. These games carry a winner forecast without a simulated point total or player lines. Altogether the updated model got 2,526 of 3,693 forecasts right (68.40%), with Brier 0.20481 and log loss 0.59547.

### What changes the pick

1. **Season and disagreement.** The scoring and win ratings sometimes favor different teams. A logistic correction on the seasons starting in 2016–22 estimated a larger November home advantage and overly cautious margins during disagreements. The model adds 0.9 / 8.4 to the home log odds in November outside neutral sites and 35% of the pre-correction log odds when those ratings disagree. The combined adjustment is capped at ±0.30. We tried different shrinkage factors and reviewed later seasons during model selection.
2. **Opening prices.** Take one provider's two opening moneylines, validate team IDs, remove the margin and multiply the log odds by 1.08. If only a paired opening spread is available, use the negative home line divided by 8.4. Blend 80% opening and 20% team log odds. The app shifts the expected scoring margin before simulation, preserving the total. The shift is disabled for live games, manual scenarios, unknown tip-off times and missing or inconsistent lines.
3. **Coverage.** A seeded sample of 1,000 full-history games yielded 995 valid moneylines and three paired spreads. Other games kept the team forecast. Among 99 disagreements with the opening market, the team model picked 47 correctly and the blend picked 54. On the other 899 priced games the winner stayed the same. The source and blend were evaluated retrospectively. Historical ESPN opening fields may differ from lines available when a user first opens the app.

Each scored game has one primary category, assigned in this order.

| Category | Games | Correct | Misses |
| --- | ---: | ---: | ---: |
| Sparse recent history | 189 | 124 | 65 |
| Opening price and team forecast disagree | 99 | 54 | 45 |
| Scoring and win ratings disagree | 384 | 227 | 157 |
| Remaining forecasts below 60% | 711 | 413 | 298 |
| Remaining favorites | 2,310 | 1,708 | 602 |

In a separate app replay on the December 27, 2026 pack, 1,200 simulation trials per full forecast gave 263 of 404 correct without opening lines and 273 with them. Brier fell from 0.22276 to 0.21530 and total MAE from 14.64 to 14.60 points. Including 62 winner-only games gave 300 and 314 correct out of 466 respectively. This app replay uses its own pack and simulation. The seasonal replay scores pregame margin probabilities directly.

### Reproduce the current replay

Use the [local cache and pack](local-data.md). The optional Python helper requests historical ESPN opening lines. Keep files outside the checkout. The seeded sample uses the compact scored export and excludes sparse cases. The full export retains missing predictions as null.

```sh
out=$(mktemp -d)
node ml/nba-experts.mjs --predictions > "$out/scored.json"
python ml/nba-openings.py < "$out/scored.json" > "$out/sample.json"
python ml/nba-openings.py --all --reuse "$out/sample.json" < "$out/scored.json" > "$out/openings.json"
NBA_OPENINGS="$out/openings.json" node ml/nba-experts.mjs
NBA_OPENINGS="$out/openings.json" node ml/nba-experts.mjs --predictions --all > "$out/nba-all.json"
python ml/nba-openings.py --pack > "$out/pack-openings.json"
node ml/evaluate-courts.mjs --replay
NBA_OPENINGS="$out/pack-openings.json" node ml/evaluate-courts.mjs --replay
```

The seasonal script reports the optional opening blend under `winnerAudit`. The `later` section compares team models on games with full history. There, `combined` is the first ensemble, `prior` includes the matchup correction and `updated` adds seasonal and disagreement terms.

## Earlier studies at `d5d6e5b`

The sections below use the original earlier-tip-off rule. The current six-hour rule changes one previous correct count from 2,386 to 2,387.

A team's winning streak can obscure close escapes, favorable opponents or a sudden run of hot shooting. In the 2023–26 regular seasons, the recent scoring model and longer-term win record favored opposite teams in 420 games. The first ensemble picked 234 of these winners (55.7%), compared with 2,139 of 3,084 (69.4%) when they agreed. The app flags these disagreements before tip-off. It still produces a full forecast for those games.

## Correcting mistakes when the two ratings disagree

On the last three complete regular seasons, the matchup correction recovered 36 misses and lost 23 correct forecasts compared with the first ensemble at `c3f32d0`. Twelve of the 13 net gains occurred in the 420 games where the scoring model and longer-term win record disagreed. Accuracy there rose from 234 to 246 correct (55.7% to 58.6%). The effect on the other 3,084 games was small, from 2,139 to 2,140 correct. Across 508 games decided by three points or fewer, correct calls increased from 274 to 280. That last group is identifiable only after the game.

| Season starting | Scored | Prior ensemble → updated correct | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| 2023 | 1,167 | 773 → 777 | 0.20885 → 0.20844 | 0.60477 → 0.60421 |
| 2024 | 1,169 | 785 → 791 | 0.20635 → 0.20611 | 0.59795 → 0.59743 |
| 2025 | 1,168 | 815 → 818 | 0.20200 → 0.20151 | 0.59045 → 0.58918 |
| **Combined** | **3,504** | **2,373 → 2,386** | **0.20573 → 0.20535** | **0.59772 → 0.59694** |

Overall accuracy reached 68.09%, up from 67.72%. Margin RMSE decreased from 14.19 to 14.16 points. Seven of the nine forecasts at or above 95% confidence were correct. In the separate December 27 app replay, the update improved from 262 to 264 correct out of 404 scored (65.35%), Brier from 0.22214 to 0.22188 and median total MAE from 14.68 to 14.64 points. No app forecast reached 95% confidence.

The correction uses three differences between the teams, each computed before tip-off.

- **Road load.** Count road games in the preceding ten days, excluding neutral sites. The existing model treats a back-to-back as a rest penalty. The new term accounts for repeated away dates even when the team had a day off between them.
- **Two-point defense.** In each of the five most recent games, subtract the points expected at 53% conversion from opponents’ actual points on two-point shots. Take the average. Both teams need five complete box scores for this component.
- **Repeat opponents.** A direct win raises one rating and lowers the other. Temper that double effect with each team's net wins against the opponent divided by all games in its last 50, within the same 330-day window.

We fitted a logistic correction with the prior ensemble's log odds as an offset on seasons starting in 2016–22. The penalty was 250 times half the sum of squared standardized coefficients. The fit in units of 8.4 points per logit gave approximately −0.162, −0.055 and −6.735. The app rounds to −0.15, −0.05 and −7, caps their combined contribution at ±3 before dividing by 8.4 and converts back using the current margin scale. The full correction requires the ensemble’s schedule support. The season replay prints `combined` for the first ensemble and `updated` for the new forecast.

We inspected over 100 candidate features and multiple combinations, including travel distance, rest, short-term shooting and rematches. The larger travel model lost 15 correct picks on the last three seasons. The compact model was chosen after looking at those seasons. Its small improvements are retrospective and may not transfer to unseen games.

## First ensemble

- The original opponent-adjusted margin rating updates after each game using the opponent's strength at that time. The new scoring model also re-estimates the strength of the entire schedule at the forecast date. It gives games a 35-day half-life, shrinks each team toward average by six games and iterates six times to account for opponents of opponents. Both scoring models discount defensive exposure to unusually hot or cold three-point shooting.
- Two independent win ratings learn from the difference between the result and the expected chance of winning. One tracks form over 360 days with a 0.025 update gain. The other reacts faster with a 100-day half-life and a 0.11 gain. Both use the same 330-day history limit as the margin ratings. Updates are capped to limit the effect of an upset.
- A logistic fit on the seasons starting in 2016–22 gave approximate point weights of 1.12 for venue and rest, 0.43 for the original margin, 0.48 for the new schedule model, 0.64 for the slow win rating and −0.15 for the fast one. The implementation uses rounded weights of 1.10, 0.45, 0.50, 0.65 and −0.15 respectively. The fast correction reduces double counting of recent streaks. October–December probabilities use 90% of the usual log odds to allow for early-season uncertainty.
- The model retains the prior score regression for total points. Equal and opposite adjustments move the two scores before applying player availability, tracking and pace. Simulated medians can still change with rounding and overtime. With fewer than 20 games for either team or fewer than ten distinct teams, the previous blend remains active. A 64-team cap bounds matrix size.

## First ensemble compared with the original ratings

Each October, the replay fits the prior score regression on earlier regular seasons. Only games with strictly earlier tip-off times enter the forecast. Each side needs at least four games in the last 100 days and a game within 35 days. The experimental design and coefficients were informed by reviews of these periods. Treat the results as retrospective.

| Seasons starting | Games | Correct before → after | Brier before → after | Log loss before → after |
| --- | ---: | ---: | ---: | ---: |
| 2016–20 | 5,463 | 3,560 → 3,562 | 0.21765 → 0.21584 | 0.62472 → 0.62026 |
| 2021–22 | 2,333 | 1,497 → 1,511 | 0.22246 → 0.22072 | 0.63573 → 0.63205 |
| 2023 | 1,167 | 775 → 773 | 0.21112 → 0.20885 | 0.61029 → 0.60477 |
| 2024 | 1,169 | 792 → 785 | 0.20731 → 0.20635 | 0.60125 → 0.59795 |
| 2025 | 1,168 | 800 → 815 | 0.20510 → 0.20200 | 0.59727 → 0.59045 |
| **2023–25 combined** | **3,504** | **2,367 → 2,373** | **0.20784 → 0.20573** | **0.60294 → 0.59772** |

The later three seasons produced 77 corrections and 71 regressions, with accuracy rising from 67.55% to 67.72%. The original margin rating alone scored 2,378 winners with a higher Brier of 0.20697. The ensemble reduced margin RMSE from 14.23 to 14.19 points against the prior deployed blend. Among 508 games decided by three points or fewer it picked 274 correctly. The final score difference is used for diagnosis only. Just eight forecasts reached 95% confidence (0.23% coverage), with seven correct.

In a separate app replay on the December 27, 2026 pack, 404 of 466 games since October 1 could be scored. The previous app engine at `6a2fa50` picked 259 winners and the first ensemble picked 262 (64.11% → 64.85%). Brier improved from 0.22229 to 0.22214. Median total MAE increased from 14.62 to 14.68 points with 1,200 trials. No pick reached 95% confidence. This comparison excludes live player reports and manual scenarios.

## Reproduce the earlier comparisons

At revision `d5d6e5b`, with the [local court cache and pack](local-data.md), run the seasonal replay and compare both engines against the same app inputs.

```sh
node ml/nba-experts.mjs
git worktree add --detach ../court-prior c3f32d0
node ml/evaluate-courts.mjs --replay ../court-prior/packages/model
node ml/evaluate-courts.mjs --replay
```

The seasonal script reads `.court-cache/nba-history.json` or the directory set by `COURT_CACHE`. The app replay uses the smaller bundled schedule. Both tests read historical results locally and print aggregate metrics.
