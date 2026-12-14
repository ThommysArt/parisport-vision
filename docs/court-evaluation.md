# Court model evaluation

The December 14, 2026 build includes 1,041 NBA game records and derived profiles for 293 ATP and 299 WTA players. The UI shows estimates only for upcoming fixtures. Team IDs and normalized player names are matched within a tour. Unmatched names reduce coverage.

## Data coverage

The training archive contains 12,740 NBA regular-season games from January 2016 through the 2025–26 season. The app ships the fitted coefficients and recent box scores. The fit requires four prior complete games per team within 100 days. Individual scoring lines use observed appearances and assume the selected player participates. The player log feed has a shorter history than the team model.

Across 2016–2026, 29,405 ATP and 27,505 WTA rows met the minimum service-point threshold. The active profiles have age data for 591 of 592 players and height for 539. Years observed are measured from the first recorded match since 2016. They may understate time on tour. The model learns service rates by tour, height, age and years observed from pre-October data. It blends the available cohort rates into the service estimate with a weight equivalent to 350 points. Direct evidence carries more weight as sample sizes grow.

Completed matches have separate reporting data. The December snapshot includes derived rates for 5,338 tennis matches during 2026. A report uses those rates only for a unique match on the same tour with matching player names and set scores within the tournament date window. Cases with missing or ambiguous data retain the available scoreboard information. Football and NBA reports load provider summaries on demand. Football pressure uses regulation shots, corners and goals in five-minute windows. NBA runs come from play-by-play scoring changes. Neither chart represents a replay of a forecast.

## Time splits and results

The NBA score regression uses 11,976 regular-season games since January 2016 from [the sportsdataverse team box scores](https://github.com/sportsdataverse/sportsdataverse-data/releases/tag/espn_nba_team_boxscores) with at least four prior games for each side. The evaluation walks forward through the following season using only earlier finals. Tennis reads annual files from 2016, discounts earlier seasons and freezes serving profiles, age/height/experience priors and Elo before October 1, 2026 and evaluates subsequent tournaments with completed singles scores. Tennis dates refer to tournament starts. Retirements, walkovers and bracketed match tie-breaks are excluded from evaluation.

| Tour | Scored / eligible | Winner accuracy | Brier | Record baseline Brier | Mean absolute total error | Central 80% coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| NBA | 305 / 367 | 63.6% | 0.2229 | 0.2279 | 15.1 points | 83.3% |
| ATP | 364 / 382 | 67.0% | 0.2099 | 0.2158 | 5.2 games | 80.2% |
| WTA | 227 / 261 | 57.7% | 0.2415 | 0.2417 | 5.0 games | 78.4% |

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

The Python step uses the [ESPN scoreboard](https://www.espn.com/nba/scoreboard) and [TennisMyLife](https://stats.tennismylife.org/tennis-match-database#usage-terms). It caches public responses under the ignored `.court-cache/` directory. Set `COURT_CACHE` for generation, training and evaluation to change that location. Providers can revise historical records. The tracked passing file contains team averages for passes and potential assists per game from the linked Hoops Junkie tables in the README. Update both columns and the date together when refreshing the dataset.

The generator targets the 2026 calendar. When rolling forward, review season boundaries, update the holdout split, re-fit the model and replace the historical evaluation text in the app and documentation.
