# Court model evaluation

The December 14, 2026 build includes 1,041 NBA game records and derived profiles for 230 ATP and 224 WTA players. The UI shows estimates only for upcoming fixtures. Team IDs and normalized player names are matched within a tour. Unmatched names reduce coverage.

## Time splits and results

The NBA score regression uses January through April regular-season games with at least four prior games for each side. The evaluation walks forward through the following season using only earlier finals. Tennis freezes serving profiles and Elo before October 1 and evaluates subsequent tournaments with completed singles scores. Tennis dates refer to tournament starts. Retirements, walkovers and bracketed match tie-breaks are excluded from evaluation.

| Tour | Scored / eligible | Winner accuracy | Brier | Record baseline Brier | Mean absolute total error | Central 80% coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NBA | 305 / 367 | 62.6% | 0.2231 | 0.2279 | 15.2 points | 83.0% |
| ATP | 341 / 382 | 68.3% | 0.2100 | 0.2212 | 5.1 games | 80.9% |
| WTA | 204 / 261 | 58.8% | 0.2403 | 0.2408 | 5.0 games | 76.5% |

Lower Brier scores mean smaller squared probability errors. The comparison uses smoothed win/loss ratios over the same recent NBA window or the pre-October tennis profile. The WTA difference is negligible. These development samples informed implementation choices. They are not an independent prospective test. Accuracy excludes fixtures without enough data. A 50% tie receives no credit. Mean absolute error compares the median total to the actual total.

The evaluation runs 256 draws per game to bound runtime. The app uses 1,200. The evaluation omits live injury feeds, NBA player props, passing snapshots, tour rankings, recent tennis news and scenario changes. It measures aggregate match outcomes and totals. No separate validation claim is made for player props, aces, quarter leads or other individual markets. Scenario adjustments and variance parameters are assumptions.

## Reproduce

From the repository root with Python 3 and Node 24 or newer, run the following for the December snapshot.

```sh
COURT_DATE=2026-12-14 python3 ml/courts.py
node ml/train-nba.mjs
node ml/evaluate-courts.mjs
pnpm check
```

The Python step uses the [ESPN scoreboard](https://www.espn.com/nba/scoreboard) and [TennisMyLife](https://stats.tennismylife.org/tennis-match-database#usage-terms). It caches public responses under the ignored `.court-cache/` directory. Set `COURT_CACHE` for both generation and evaluation to change that location. Providers can revise historical records. The tracked passing file contains team averages for passes and potential assists per game from the linked Hoops Junkie tables in the README. Update both columns and the date together when refreshing the dataset.

The generator targets the 2026 calendar. When rolling forward, review season boundaries, update the holdout split, re-fit the model and replace the historical evaluation text in the app and documentation.
