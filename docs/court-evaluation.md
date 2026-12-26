# Historical court model evaluation

This report describes a private December 2026 pack. The public source excludes the data and weights. CI fixtures are invented and have no predictive significance. Review [provider limits](../THIRD_PARTY.md) and [setup](local-data.md) before importing data.

The December 14, 2026 build includes 1,041 NBA game records and derived profiles for 293 ATP and 299 WTA players. The UI shows estimates only for upcoming fixtures. Team IDs and normalized player names are matched within a tour. Unmatched names reduce coverage.

## December 24 model comparison

The comparison uses fresh downloads from the same public providers, 1,200 seeded simulations per match and an October 1, 2026 cutoff. Data and fitted parameters stay outside Git. Only matches with a forecast enter each comparison. Winner accuracy requires probability strictly above 50%. Lower Brier and mean absolute total error (MAE) are better.

| Sample | Scored | Winner accuracy before → after | Brier before → after | Total MAE before → after |
| --- | ---: | ---: | ---: | ---: |
| NBA, earlier finals | 391 | 62.9% → 63.9% | 0.2251 → 0.2241 | 14.82 → 14.69 points |
| ATP, event ranks and recent scores | 368 | 66.3% → 66.0% | 0.2102 → 0.2096 | 5.19 → 5.18 games |
| WTA, event ranks and recent scores | 286 | 59.1% → 59.8% | 0.2387 → 0.2338 | 4.94 → 4.98 games |

The NBA change got four more winners right. With event ranks and recent scores, ATP lost one correct winner and WTA gained two. WTA total error increased slightly. The small differences may be sampling or simulation noise. These historical comparisons informed model choices and need prospective testing. They do not establish 95% accuracy. Both replay commands show how often a forecast clears each confidence threshold, including 95%, along with observed accuracy and a Wilson interval. Coverage is relative to scored matches. Repeated participants and tournaments can make outcomes dependent.

**NBA.** The ridge still estimates total points. A separate rating tracks each team's scoring margin relative to expectations against its opponent, using up to 330 days of earlier finals. Ratings decay toward zero with a 360-day half-life. The expected margin includes a 2.2-point home advantage outside neutral venues and a two-point penalty for under 36 hours of rest. Each side receives an opposite adjustment of 5% of the margin error, capped at 1.25 points per game. The rating weight increases to 80% once both teams have 20 games. Opposite shifts preserve the ridge total before personnel and pace effects. Resampled quarters now contribute deviations from their historical means. Previously they canceled 40% of changes to projected scoring. These weights are development choices, including exploratory comparisons on earlier seasons. The test uses ESPN finals and excludes passing, player availability and manual scenarios.

**Tennis.** The difference in service probabilities blends the existing serve, return and form model with a separate estimate from Elo and the log ratio of two valid singles rankings. The rating estimate is capped at ±12 percentage points and receives 25% weight for ATP and 50% for WTA. Missing or one-sided rankings use Elo alone for this component. Draw seeds never stand in for ranks. The shift is split symmetrically before the fitness scenario and safety bounds. Recent retirements can trigger warnings without contributing to form. Next Gen ATP Finals use shorter sets and no-ad scoring, so the regular simulator withholds those markets.

The tennis comparison freezes profiles at October 1 and uses tournament ranks and previous scores from a seven-day window. Tournament starts approximate play dates, so other matches with the same start date stay out. This feed cannot reconstruct round order or exact workload. Earlier seasons and the October–December 2026 sample informed the blend. The regular pack evaluation omits the rank and recent-score feed. With those inputs absent, ATP winner accuracy fell from 68.8% to 67.1% and WTA rose from 59.1% to 61.2%. Brier scores moved from 0.2088 to 0.2086 for ATP and 0.2369 to 0.2332 for WTA. These runs score the same matches as the table. They show how sensitive the estimates are to the available inputs.

To reproduce, build the local data following the steps below with `COURT_DATE=2026-12-24`. Use a separate source directory for the earlier engine. The commands below leave the benchmark JSON files untouched.

```sh
git worktree add --detach ../court-baseline 93271af
node ml/evaluate-courts.mjs --replay ../court-baseline/packages/model
node ml/evaluate-courts.mjs --replay
node ml/tennis-replay.mjs --compare
```

The first two runs use identical local packs and omit ranks and recent tennis scores. The last compares the point-stat model with and without the rating blend on the same rank and form inputs. The earlier December 14 figures and coefficient sweeps below describe the previous model.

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
