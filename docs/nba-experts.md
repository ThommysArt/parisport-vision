# NBA winner and margin replay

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

## Reproduce

With the [local court cache and pack](local-data.md), run the seasonal replay and compare both engines against the same app inputs.

```sh
node ml/nba-experts.mjs
git worktree add --detach ../court-prior c3f32d0
node ml/evaluate-courts.mjs --replay ../court-prior/packages/model
node ml/evaluate-courts.mjs --replay
```

The seasonal script reads `.court-cache/nba-history.json` or the directory set by `COURT_CACHE`. The app replay uses the smaller bundled schedule. Both tests read historical results locally and print aggregate metrics.
