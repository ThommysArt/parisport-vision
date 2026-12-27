# Historical court model evaluation

For the latest models and multi-season tests, see the [NBA](nba-experts.md) and [tennis](tennis-experts.md) reports. The updated benchmark runs 1,200 trials and calculates the simple record baseline’s accuracy from its own predictions. Older exports copied the main forecast’s accuracy into that field.

This report describes a private December 2026 pack. The public source excludes the data and weights. CI fixtures are invented and have no predictive significance. Review [provider limits](../THIRD_PARTY.md) and [setup](local-data.md) before importing data.

The December 14, 2026 build includes 1,041 NBA game records and derived profiles for 293 ATP and 299 WTA players. The UI shows estimates only for upcoming fixtures. Team IDs and normalized player names are matched within a tour. Unmatched names reduce coverage.

## December 24 model comparison

The latest engine made 25 more correct picks across 1,045 scored matches than the original release engine. Most of the gain came from WTA. These are historical development comparisons. The same period informed some model choices and a new future sample is needed.

| Sample | Scored | Winner accuracy | Brier | Total MAE |
| --- | ---: | ---: | ---: | ---: |
| NBA | 391 | 62.9% → 63.9% → 64.2% | 0.2251 → 0.2241 → 0.2221 | 14.82 → 14.69 → 14.73 points |
| ATP | 368 | 66.3% → 66.0% → 67.1% | 0.2102 → 0.2096 → 0.2099 | 5.19 → 5.18 → 5.11 games |
| WTA | 286 | 59.1% → 59.8% → 65.0% | 0.2387 → 0.2338 → 0.2294 | 4.94 → 4.98 → 4.90 games |

Each row compares the original release method, the first opponent or Elo blend, and the revised model. Lower Brier and mean absolute total error (MAE) are better. The revised model slightly worsened NBA total error and ATP Brier relative to the intermediate version. Each simulator used 1,200 seeded trials per match. A winning prediction must assign the winner more than 50%. The scored sample excludes fixtures without sufficient data.

The NBA total regression and tennis profiles use an October 1, 2026 cutoff. NBA schedule and box-score inputs advance after each result. The test excludes individual availability, passing and manual scenarios. Tennis uses event ranks and previous scores from a seven-day window. Tournament starts approximate play dates. All results sharing a start date stay out of one another's recent feed. The simulator cannot reconstruct exact round order or workload. Without ranks or recent scores the revised ATP model scored 67.9% with 0.2090 Brier and WTA scored 64.3% with 0.2321 Brier on the same fixtures.

**No full-model prediction in this comparison reached 95%.** Among the 17 ATP matches with forecasts of at least 90%, 15 were correct. WTA had 14 correct out of 17. These samples are too small to support a reliable hit-rate claim.

### NBA error analysis

For 3,504 regular-season games from October 2023 through spring 2026 we isolated the rating that predicts score difference using team results and schedule strength alone. This separate test excludes the total regression and availability terms. The original schedule rating missed 1,143 winners. Of these misses, 561 had a favorite below 60%, 238 ended within three points and 413 would change winner if both teams shot 36% on threes at their actual attempt counts. The categories overlap. This last calculation is a sensitivity check on final scores. A change in shooting would also affect possessions and decisions in a real game.

The revised update discounts 70% of the opposing team's deviation from 36% on threes when updating a team's rating. A team still gets credit for its own makes and faces the full cost of allowing more attempts. Missing shot data uses the score alone. With the same prior information and lookback, accuracy rose from 67.38% to 67.87%, Brier fell from 0.20726 to 0.20697 and margin root mean squared error moved from 14.21 to 14.20 points. Only one fixture cleared 95% confidence. Tests with heavier discounts on both teams' shooting, or higher and lower learning rates, produced mixed results.

Both versions start from a 2.2-point home edge outside neutral venues and a two-point penalty for under 36 hours of rest. Each game updates each side by 5% of its adjusted error, capped at 1.25 points. Ratings use at most 330 days of results with a 360-day half-life. The schedule estimate receives up to 80% weight once both teams have 20 games. Opposite shifts to the team projections preserve the ridge total before personnel and pace effects. Resampling centered quarter errors avoids canceling changes to the projected scoring level.

Pregame winner and six-point margin probabilities now use a logistic distribution centered on the projected gap with a scale of 8.4 points at normal tempo. A six-point win uses a 5.5-point continuous boundary. The same matchup always gets the same pregame probability regardless of trial count or game ID. Live outcomes still condition simulated scores on the actual lead and clock.

### Tennis error analysis

Winning a match does not require winning more games overall. In a separate rolling test of the new point-rating component, 704 winners had no advantage in total games won. In 368 of these matches the rating missed the winner. The model also struggled when recent all-court performance and surface performance pointed to opposite players. That subset accounted for 1,158 misses in 2,579 matches. Clients now flag this disagreement and identify forecasts below 60% confidence.

| Point-rating component | Scored | Accuracy | Brier | Misses below 60% confidence | Misses in deciding sets | Correct at ≥95% confidence |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ATP | 7,373 | 65.28% | 0.21393 | 1,214 / 2,674 | 1,083 / 2,487 | 41 / 43 |
| WTA | 6,819 | 66.29% | 0.20919 | 1,069 / 2,322 | 976 / 2,378 | 39 / 40 |

The rolling test scored January 2024 through September 2026 before updating on each tournament date. It used the fitted logistic layer alone, with available ranks, known surfaces and at least three prior qualifying matches per player. Across both tours it reached 95% confidence on just 83 of 14,192 matches (0.58% coverage). The 80 correct picks imply 96.39% conditional accuracy with an approximate Wilson interval of 89.90–98.76%. Match outcomes can be correlated within tournaments and across repeated players. This component check does not measure the app's full simulation. Deciding sets and realized game counts are diagnostics only.

The new profile stores five strength estimates. Fast and slow all-court ratings and separate hard, clay and grass ratings learn from each player's service-point win rate relative to the opponent's. The observed difference minus the entering rating difference is clipped to ±0.24. Both players move in opposite directions with gains of 0.1, 0.025 and 0.05 respectively. Ratings retain 90% of their value across seasons. Short-set events, retirements, walkovers and defaults are excluded from this update.

Two logistic regressions per tour use 13,946 ATP and 12,863 WTA training matches from 2018–23, with prior history from 2016. With both ranks available, the model uses fast and surface differences and the log ratio of ranks. Without ranks it substitutes the slower all-court difference for the rank term. Unknown surfaces use the slow all-court rating. The fitted gap carries 85% weight with 15% left for serve, return and recent form. The adjustment preserves the mean service environment before fitness and safety limits. The regular simulator withholds short-set Next Gen events.

**Existing packs need regeneration to use the new tennis ratings.** If either profile lacks the five values, the client retains the first blend. That blend uses Elo and the log ratio of paired ranks at 25% weight for ATP or 50% for WTA. Missing or one-sided rankings leave Elo alone in this component. Draw seeds never stand in for ranks.

### Reproduce

Build the local court data following the steps below with `COURT_DATE=2026-12-24`. Use a separate source directory for each earlier engine. The commands below read the same generated data without overwriting benchmarks.

```sh
git worktree add --detach ../court-baseline 93271af
git worktree add --detach ../court-intermediate c028103
node ml/evaluate-courts.mjs --replay ../court-baseline/packages/model
node ml/evaluate-courts.mjs --replay ../court-intermediate/packages/model
node ml/evaluate-courts.mjs --replay
node ml/tennis-replay.mjs --compare
COURT_DATE=2026-12-24 .venv/bin/python ml/fit-points.py
node ml/nba-errors.mjs
```

The first three replays omit ranks and recent tennis scores. The tennis comparison supplies both inputs to all three model variants. The last two commands isolate the point and schedule components. The earlier December 14 figures and coefficient sweeps below describe the previous model.

## Data coverage

The training archive contains 12,740 NBA regular-season games from January 2016 through the 2025–26 season. The app ships the fitted coefficients and recent box scores. The fit requires four prior complete games per team within 100 days. Individual scoring lines use observed appearances and assume the selected player participates. The player log feed has a shorter history than the team model.

Across 2016–2026, 29,405 ATP and 27,505 WTA rows met the minimum service-point threshold. The active profiles have age data for 591 of 592 players and height for 539. Years observed are measured from the first recorded match since 2016. They may understate time on tour. The model learns service rates by tour, height, age and years observed from pre-October data. It blends the available cohort rates into the service estimate with a weight equivalent to 350 points. Direct evidence carries more weight as sample sizes grow.

Completed matches have separate reporting data. The December snapshot includes derived rates for 5,338 tennis matches during 2026. A report uses those rates only for a unique match on the same tour with matching player names and set scores within the tournament date window. Cases with missing or ambiguous data retain the available scoreboard information. Football and NBA reports load provider summaries on demand. Football pressure uses regulation shots, corners and goals in five-minute windows. NBA runs come from play-by-play scoring changes. Neither chart represents a replay of a forecast.

## Completed match sources

The basketball Archive offers 1,041 searchable games. The additional sources below are bundled snapshots from December 14, 2026. A refresh in the app updates ESPN feeds. Regenerating the files below for a local build updates the archives. A game outside these archives can have only the data supplied by ESPN. The model's 2016 training start does not imply point-by-point coverage from 2016.

- [TennisMyLife](https://stats.tennismylife.org/tennis-match-database#usage-terms) supplies event context, service counts and player attributes. Prior meetings are limited to active profiles, use dates before the forecast and exclude retirements, walkovers and defaults. Tournament dates can precede play by several days. For completed events we exclude the immediately preceding tournament window from prior meetings.
- The [Tennis Abstract Match Charting Project](https://github.com/JeffSackmann/tennis_MatchChartingProject) by Jeff Sackmann and volunteer charters supplies 409 men's and 393 women's matches, including some events outside the main tours. Of these, 722 align with the TennisMyLife snapshot and 80 have chart-only reports, giving 5,418 unique reports in the tennis Archive. Chart-only statistics come from the point log. Individual contributors are credited in Tactics. The derived point tapes and stroke counts in `chart-m.json` and `chart-w.json` are adaptations under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The generator converts shot notation into approximate rally lengths, serve direction, point outcomes and stroke counts. Matches must have ordered points, consistent game scores, a unique date within two days, matching players, tour and set results. The chart and tournament totals remain separate. Pressure points count tie-break points, break points, set points and points from deuce onward once each.
- [Ball Exclusives](https://ballexclusives.com/data/) supplies NBA box scores, team comparisons, runs, bench and clutch scoring for 354 completed games. The archive uses ESPN event identifiers and may share upstream data with ESPN. Scores and identifiers must agree. The importer validated 353 scoring series against their finals and withheld the remaining series. A four-minute bar is a scoring total for that interval. Overtimes are shown individually.
- [Football-Data.co.uk](https://www.football-data.co.uk/englandm.php) supplies 668 recent results across eleven league files, including half-time scores, discipline, shots, corners, referees and expected goals where published. The join requires league, ordered teams, a date within 36 hours and the same final score.

## Time splits and results

The NBA score regression uses 11,976 regular-season games since January 2016 from [the sportsdataverse team box scores](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_nba_team_boxscores) with at least four prior games for each side. The evaluation walks forward through the following season using only earlier finals. Tennis reads annual files from 2016, discounts earlier seasons and freezes serving profiles, age/height/experience priors and Elo before October 1, 2026 and evaluates subsequent tournaments with completed singles scores. Tennis dates refer to tournament starts. Retirements, walkovers and bracketed match tie-breaks are excluded from evaluation.

| Tour | Scored / eligible | Winner accuracy | Brier | Record baseline Brier | Mean absolute total error | Central 80% coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NBA | 305 / 367 | 63.6% | 0.2229 | 0.2279 | 15.1 points | 83.3% |
| ATP | 364 / 382 | 67.0% | 0.2099 | 0.2158 | 5.2 games | 80.2% |
| WTA | 227 / 261 | 57.7% | 0.2415 | 0.2417 | 5.0 games | 78.4% |

Lower Brier scores mean smaller squared probability errors. The comparison uses smoothed win/loss ratios over the same recent NBA window or the pre-October tennis profile. The WTA difference is negligible. These development samples informed implementation choices. They are not an independent prospective test. Accuracy excludes fixtures without enough data. A 50% tie receives no credit. Mean absolute error compares the median total to the actual total.

The evaluation runs 256 draws per game to bound runtime. The app uses 1,200. The evaluation omits live injury feeds, NBA player props, passing snapshots, tour rankings, recent tennis news and scenario changes. It measures aggregate match outcomes and totals. No separate validation claim is made for player props, aces, quarter leads or other individual markets. Scenario adjustments and variance parameters are assumptions.

## Regularization audits

The courts receive the same out-of-time audit the football ratings get in `ml/regularization-replay.mjs`.

`ml/nba-replay.mjs` refits the NBA score regression at alternative L2 penalties on the public sportsdataverse archive and scores the current season (321 games through December 16) out of time. Win probabilities come from the training margin spread, so Brier scores are comparable across rows but not identical to the simulation table above.

| L2 penalty | Winner accuracy | Brier | Margin slope |
| ---: | ---: | ---: | ---: |
| 0 (none) | 62.9% | 0.2224 | 0.79 |
| 0.1 | 64.2% | 0.2229 | 0.86 |
| 0.25 (shipped) | 63.9% | 0.2235 | 0.95 |
| 0.5 | 63.6% | 0.2246 | 1.08 |
| 1 | 63.2% | 0.2268 | 1.34 |
| 2 | 62.6% | 0.2310 | 1.86 |

A margin slope near 1 means predicted margins spread like real ones. The shipped 0.25 penalty sits at the crossover: dropping the penalty lifts accuracy slightly but over-disperses margins (slope 0.79), while heavier penalties push predictions together. Training only on the last three or five seasons instead of 2016 onward changed nothing (63.6%, 0.2235). The penalty stays.

Feature design was tested the same way and rejected: exponential instead of flat averages over the prior window, wider or shorter windows (60 to 200 days, 15 to 30 game caps), numeric rest days and sample-depth terms, and a dedicated margin regression for winner probability all landed within sampling noise of the shipped features or worse. One systematic effect was real: league scoring drifts between seasons, and predicted totals ran 2.8 points high in the 2026-27 holdout. The fit therefore ships the mean residual of its last 300 training games (`drift` in `nba-fit.json`) and `predictScore` removes half of it per team; the correction improved total MAE from 14.83 to 14.72 points out of time without moving accuracy, Brier or margin calibration, and could not have been captured by recalibrating on the prior season (that made it worse).

`ml/tennis-replay.mjs` sweeps the strength coefficients in `courtModel.ts` one at a time against the holdout, with recent match feeds built from the same public season files so the form-sensitive terms are measurable — the earlier holdout carried no feeds and could not test them. December 2026 findings, consistent across both tours: the recent-form trend coefficient was underweighted and moved from 0.0015 to 0.003 (ATP Brier 0.2091 to 0.2073, WTA 0.2458 to 0.2413 with feeds; adding the old rank term back costs both tours, so it was removed — it duplicated the Elo signal), and the four-day workload penalty never binds in the holdout and stays as a documented assumption. Pressure weighting and the serve prior remain optimal or tied for WTA on every axis, so they stay too. The workload, pressure and prior values are now measured assumptions rather than unverifiable constants.

## Reproduce

From the repository root with Python 3.15 and Node 26, run the following for the December snapshot.

```sh
export COURT_DATE=2026-12-14
python3 ml/courts.py
python3 ml/charting.py
python3 ml/reports.py
node ml/optional-data.mjs
node ml/train-nba.mjs
node ml/evaluate-courts.mjs
node ml/nba-replay.mjs
node ml/tennis-replay.mjs
pnpm check
```

The Python step uses the [ESPN scoreboard](https://www.espn.com/nba/scoreboard) and [TennisMyLife](https://stats.tennismylife.org/tennis-match-database#usage-terms). It caches public responses under the ignored `.court-cache/` directory. Set `COURT_CACHE` for generation, training and evaluation to change that location. Providers can revise historical records. The private passing file contains team averages for passes and potential assists per game from the linked Hoops Junkie tables in the README. Update both columns and the date together when refreshing the dataset.

The generator targets the 2026 calendar. When rolling forward, review season boundaries, update the holdout split and re-fit the model. `ml/evaluate-courts.mjs` rewrites the historical check line in `packages/model/court-evaluation.json` and the NBA, ATP and WTA pools in `packages/model/benchmark.json`; the app reads both directly, so no hand-edited text remains.
