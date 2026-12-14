# Parisport Vision 0.4.0

Parisport Vision covers football, NBA basketball and ATP/WTA singles. The trained football model runs on the device. A standalone browser version runs the same model locally. The app includes a release database, local retraining, scenario simulation, a specialist reviewer and before-kickoff evaluation. The packaged data works offline. Fresh fixtures, news, weather, prices, lineups and live events require a connection. No API key, account or paid service is required. The app does not place bets.

## License and forecast limits

Original code is available under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) and [third-party rights](THIRD_PARTY.md) for exceptions, credits and distribution limits. Real sports data, trained packs, third-party assets and trademarks are outside the code license.

**Predictions are experimental.** Inputs can be incomplete, stale or wrong. No accuracy, result, winning bet or profit is guaranteed. This project provides information only and gives no betting or financial advice. Wagers can lose the entire stake. Check sources independently and follow applicable laws. The software is provided as is. Sections 7–9 of the license describe the warranty disclaimer and limits on liability, subject to applicable law and written agreements. These terms cannot eliminate every legal obligation.

**Before upgrading a source checkout, [back up your local pack](docs/local-data.md).** The public source requires separately obtained or rebuilt data to run. No pack is fetched during install. Existing installations keep their data. The features and evaluation figures below describe the December 2026 private reference pack. Public CI uses isolated synthetic test cases that cannot run as normal client forecasts.

## Basketball and tennis

In **Matches**, choose Basketball or Tennis. Search by team, player or tournament, filter by local date, and switch between Schedule, Results, Saved and Archive. In the tennis Archive, choose **With point log** to browse the 802 charted matches. Open a fixture for a dedicated match page. Back returns to the list and keeps your filters. In **Matchup**, choose Football, Basketball or Tennis before selecting opponents. Tennis supports ATP or WTA singles, with best of three or five in the ATP lab. History covers football.

- Both clients fetch [NBA scoreboards](https://www.espn.com/nba/scoreboard) and [ATP and WTA singles draws](https://www.espn.com/tennis/scoreboard) from ESPN when opening the sport or refreshing. The window runs from seven days ago through seven days ahead. Source coverage varies and an empty draw is possible. Refresh to check scores and scheduling changes. Times marked TBC retain the provider date. Doubles, unknown pairings and other basketball leagues are excluded.
- Open a ticket for **Overview**, **Stats**, **Markets**, and **Simulate**. Overview shows a score, the central 80% simulation range and the chance each team leads after each quarter or each player wins a set. Grey is the chance of a tie or of a set never being played. In Stats, set probabilities are conditional on playing that set.
- **Markets** lets you move each line in whole units and pin an over, under, winner or other outcome. One selection per match. A new pick replaces the previous selection. Choose NBA or Tennis in **Bet slip** to find upcoming winners for a date window. Select **Mixed** to include pinned selections across sports. Court picks are unpriced and the combined price is unavailable whenever a pick has no quote. The forecast assumes independence and excludes started games and older pins without probabilities. Scenarios cannot be pinned. Saved snapshots and started matches cannot receive picks.
- **NBA** uses a ridge regression fitted to 11,976 regular-season games since 2016 with earlier box scores available. Each team contributes up to 15 prior games of scoring, defense, assists, rebounds, three-point production and volume, shooting trips, assisted baskets, recent margin changes, wins and rest. A dated snapshot of [passes](https://hoopsjunkie.io/stats/2026-27/teams/tracking/passes) and [potential assists](https://hoopsjunkie.io/stats/2026-27/teams/tracking/potential-assists) informs ball movement for the next 100 days. Refreshing a match does not update that snapshot.
- Opening a future NBA game requests up to five recent ESPN box scores per team and the [injury report](https://www.espn.com/nba/injuries). Players marked out only affect scoring when they contributed in the recent sample. The penalty uses minutes played indirectly via actual points and assists per appearance, weighted by participation and capped at 13 team points. Questionable players remain visible. Player lines assume participation. Simulate removing a lead contributor or changing tempo by 6%.
- **Tennis** uses 2016–2026 ATP and WTA serve, return, break point, first and second serve, ace and double fault profiles plus Elo with annual decay. Where available, age, height and years observed in the archive inform a small adjustment to service strength. Experience is a lower bound for players whose careers began before 2016. The simulation plays points through deuce, games, sets, tie-breaks and deciding sets. Known surfaces get extra weight. Auto uses tournament names and falls back to all surfaces. Check the surface and match format before interpreting a forecast. A major or final increases the influence of break-point performance. Test a surface change or a four percentage point drop in one player's service-point probability. The ESPN news check looks for full names in recent injury and withdrawal reports. Coverage is incomplete. A headline or a retirement cannot establish current fitness.
- In football Markets, choose a scorer on either side. Players outside a confirmed XI carry a conditional estimate. In NBA Overview or Markets, select a roster player to request individual game logs. Players reported out receive no scoring line.
- Open a completed match for team comparisons, scoring or pressure charts, sortable player statistics and key incidents. **Tactics** compares NBA shot selection, assisted scoring and rotations or tennis serving, returning and pressure points when covered. Football pressure uses weighted attacking events. Tennis uses the scoreboard plus archived 2026 match rates when the tour, players, set scores and date window identify one match. Where the [Tennis Abstract Match Charting Project](https://github.com/JeffSackmann/tennis_MatchChartingProject) covers the match, open **Points** and expand a game to see individual serves, rallies and finishes. Supplementary football and NBA archives can fill gaps in ESPN coverage. See [source dates and terms](docs/court-evaluation.md#completed-match-sources).
- Fixture feeds are reused for up to an hour, expiring earlier at kickoff. Live boards have a 20-second lifetime, live summaries bypass storage and confirmed final summaries last seven days. Concurrent requests share a response and a rate limit pauses requests to that host.
- Estimates use 1,200 seeded simulations. Totals and set markets are withheld when recent NBA box scores or either player's serve profile are missing. Record, ranking and form comparisons can still provide a labelled fallback. The schedule covers seven days either side of today. Basketball history additionally includes a frozen ESPN archive. No markets are priced and simulation frequencies are experimental.
- The derived tennis profiles use [TennisMyLife annual files](https://stats.tennismylife.org/tennis-match-database#usage-terms) for personal, educational and non-commercial research. Raw CSV files stay in the local cache. Obtain permission from the provider before commercial use. [Reproduction and historical evaluation](docs/court-evaluation.md) describe the data windows and limitations.
- Run `pnpm check` for both type checks and model tests, `pnpm build:web && pnpm test:web` for the standalone production smoke test, and `pnpm --filter native exec expo export --platform web && pnpm test:app` for the Expo export. Sports smoke tests use deterministic ESPN-shaped fixtures.

## Using football

- **Matches** shows fixtures for each of the next 21 local dates. Choose **Results** for the most recent completed matchday, then browse up to 14 days back. Search across the schedule by team or competition. **Leagues** includes the domestic competitions, national teams and international clubs. **Warnings** surfaces material concerns. **Shortlist** filters by an experimental estimate below 40% that the form specialist's favored side will fail to win. A shortlisted game can still have warnings.
- Open a match for **Review**, **Teams**, **Simulate** and **Markets**. Review compares models, explains risks and shows available weather, club news and live pressure. Teams shows form, points scenarios, tactical statistics and estimated or confirmed starters. Tap a player to inspect appearances and frequent co-starters. Edit squad records personal scenarios separately.
- **Simulate** changes the score, exact minute, red cards, pressure, late fatigue and each side’s scoring rate. Select 2,000 to 100,000 simulations. Similar matches are retrieved by comparing pre-match inputs. The simulator is experimental and stays separate from the published probabilities.
- The **Saved** filter in Matches follows starred fixtures while they remain in the schedule. **Matchup** forecasts hypothetical games inside a training pool. The historical teams may have changed divisions. A team requires a rating in that pool.
- **Bet slip** starts with today in local time. Choose an inclusive range across the next 21 days and any number of available matches. Automatic picks require prices checked within 48 hours and exclude Wait and Abstain. They rank by the lower of the main and form probabilities when available, with Reconsider last. Major-game priority promotes a curated list of teams and tournaments and skips Reconsider. It does not imply a higher chance of winning.
- **Markets** pins one event per fixture across sessions, separately from automatic picks. Changing the event replaces that fixture’s previous selection. Unpriced picks have no combined odds. The slip compares all-hit estimates under independence, highlights the weakest selection, and flags repeated teams, adverse reviews and model disagreements. These are experimental estimates. No profit is implied.
- **Appearance** in Settings offers system, light and dark modes. Material 3 Expressive uses Android 12+ dynamic colors with a Material fallback. The floating native tab bar requires a native build.
- **History** separates monthly backtests, the local 28-day holdout and prospective forecasts. The forecast journal records observations in the last 72 hours, last 24 hours and at lineup confirmation when the app has the relevant data. The first automatic forecast remains frozen for evaluation. Manual scenarios are excluded. History compares reviewer alerts with missed results and the later checkpoints with the original predictions on those same games. Rescheduled matches lose the original entry. Unresolved forecasts expire after 14 days. The report retains 90 days. Opening a past match recalculates with current ratings.
- **Settings** estimates app-managed storage and shows database counts. Restore bundled data to discard downloads and local fits while retaining history and preferences. Clear history or manual edits independently. Reset app removes the two app-owned stores and restores defaults. Every action requires confirmation. The release database remains installed.

## Historical data coverage

The 13 December 2026 release includes 63,309 matches from January 2016, comprising 41,310 domestic results, 10,753 men's international results and 11,246 international club results. The eleven domestic leagues have separate models. National teams and international clubs each use a shared cross-competition pool. The archive covers 295 national sides and 956 clubs in international play, including sparse and historical teams.

The 27 international schedule mappings cover World Cups and qualifying, national friendlies, European Championship and qualifying, UEFA and Concacaf Nations Leagues, Copa América, AFCON, Asian Cup, Gold Cup, Champions League, Europa League, Conference League, UEFA Super Cup, Libertadores, Sudamericana, the Concacaf, CAF and AFC champions competitions, Club World Cup and Intercontinental Cup. Coverage is provider-dependent and incomplete. The bundled window has 248 upcoming domestic and 30 international fixtures.

The release used 1,491 real xG pairs from 2026–27. Earlier results fall back to shot and corner proxies or goals. The player archive contains 1,434,686 appearance rows since 2016. Recent summaries supplied 2,357 matches with complete starting XIs and 9,113 team-player profiles across 476 teams. Of these, 5,555 profiles matched a unique normalized historical name. This is a count of profiles, not unique people. Club and national profiles can describe the same player. Archived manager names carry their observation dates. Team news, substitutions, travel, tactical aggregates and lineups have shorter coverage than results.

### Sources and attribution

- [Football-Data](https://www.football-data.co.uk/data.php) supplies league results, xG, shot statistics and benchmark prices. [ESPN](https://www.espn.com/soccer/) supplies schedules, team badges, international records, news links, statistics and live summaries.
- [International football results by Mart Jürisoo](https://github.com/martj42/international_results) supplement national matches. ESPN takes precedence for matched teams within one day. ESPN matches explicitly marked as going beyond regulation are excluded from training. Supplemental historical final scores may include extra time.
- [David Cariboo's player and club dataset](https://www.kaggle.com/datasets/davidcariboo/player-scores) provides historical appearance and manager records. [Fantasy Premier League](https://fantasy.premierleague.com/) and [Transfermarkt](https://www.transfermarkt.com/) provide availability signals. Wikipedia club season tables are aggregated and transformed under [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/).
- [GeoNames](https://www.geonames.org/) city data, adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), supplies approximate venue locations. Distances use city centers and a team's frequent home venue. [Open-Meteo](https://open-meteo.com/) provides hourly forecasts at stadium-city coordinates. The app sends venue coordinates only. These estimates do not measure actual travel, rest or physical condition.

The raw cache stays in ignored storage. URL and SHA-256 manifests live under ml. Public access can change. Check provider terms and rights before redistribution or commercial use. Source availability does not guarantee permission to redistribute source content or club marks.

## Model and evaluation

The regularized Poisson model learns home and away scoring intercepts, team attack and defensive weakness from dated results. It downweights older matches with a 210-day domestic or 730-day international half-life. The target uses 55% xG where available and otherwise blends 32% rescaled pressure when both teams have statistics. Neutral fixtures share a scoring intercept. The form specialist independently learns scoring rates from chronological updates to Elo, chance quality, recovery and results. Domestic leagues use a 28% form weight when blending log rates. National teams use ratings with context and retain form for independent review. International club games use 48 shallow gradient-boosted Poisson trees trained across all pools. The trees learn from both team perspectives using the pre-match feature history. They run locally with updated form inputs and ship new weights with release packs. A ratings and form blend remains available as a fallback. Odds stay outside training.

The reviewer learns from the form specialist's errors before updating on each match. Its binary risk concerns the stronger side failing to win, including a draw. Rule-based checks cover data freshness, workload, lineup disruption, finishing, keeper dependence, team shape, volatility, schedule and disagreement. They produce Publish, Qualify, Reconsider, Wait or Abstain. Up to four combined absences are informational. Five to seven prompt a watch, and eight or more trigger one high squad warning. When a team has at least three losses and four negative chance balances in five recent matches, a bounded adjustment accounts for weak chance creation or chances conceded. A flag is not an empirically calibrated probability of the named event. Team-tagged headlines never directly move probabilities. Points scenarios hold the rest of the table fixed and exclude special rules and deductions.

Goal markets integrate the independent score distribution after context adjustments. Half-goal handicap and total lines avoid pushes. The 2UP reflection calculation assumes uniform ordering of goals given the score. Scorers use shrunken per-appearance rates and depend on playing time. The separate five-minute simulation uses timing, substitution and dismissal rates learned from 1,955 reconciled regulation games with 5,972 goals. Dismissal effects are associations. The simulation also varies intensity with the score and fatigue. Live simulations condition on score, time, observed red cards and recent pressure while the match is open. Other markets remain pre-match estimates.

Monthly walk-forward evaluation from August 2025 retrains on earlier dates. The table excludes live availability, lineup, news and weather effects, which require prospective evaluation. The shortlist uses the deployed model for each pool with an exploratory risk filter.

| Pool                | Matches | Ratings 1X2 | Blend 1X2 | Trees 1X2 | Selected model | Log loss | Shortlist 1X2 | Shortlist size |
| ------------------- | ------: | ----------: | --------: | --------: | -------------- | -------: | ------------: | -------------: |
| Domestic            |   5,244 |      50.88% |    51.32% |    50.46% | Blend          |   0.9988 |        71.69% |          1,088 |
| National teams      |   1,550 |      62.06% |    61.55% |    60.32% | Ratings        |   0.8565 |        75.58% |            729 |
| International clubs |   1,592 |      52.64% |    52.39% |    53.08% | Trees          |   0.9859 |        70.47% |            342 |

The tree replay freezes the weights trained on the 54,923 games before 1 August 2025 and refreshes the form inputs monthly. Teams without form history use ratings. The release forest uses all 63,309 matches. The pool choices were informed by this replay and need prospective testing. The models selected for release got 4,498 of 8,386 results correct, including 1,572 of 2,159 on the exploratory shortlist. No result validates 95% accuracy. Lower log loss and Brier scores are better. The local holdout evaluates the ratings model, and the release report compares those ratings with normalized prices.

## Development

Use Node 26.15.0 LTS, pnpm 12.29.0 and Python 3.15.3. See [toolchain and compatibility](docs/toolchain.md). Run from the repository root with an authorized pack or follow the [rebuild and isolated test instructions](docs/local-data.md).

```sh
pnpm install --frozen-lockfile
uv venv --python 3.15.3
uv pip install -r ml/requirements.txt
pnpm data restore /absolute/private-directory
pnpm dev
pnpm web
```

`pnpm web` starts the standalone browser app in `apps/web`. It loads the release pack and runs ratings, specialists, trees, context adjustments and market calculations locally in the browser. `pnpm build:web` creates a static production build. The browser version keeps the same matches, review, team news, simulation, markets, bet-slip and history workflows in a responsive page with system, light and dark appearance plus a Material-style fallback. It stores favorites, pinned slip events, manual squad edits, appearance and checked-price timestamps in `localStorage`; it has no native background tasks and depends on provider cross-origin policies for refreshes. Use `pnpm --filter native web` for the Expo web target or `pnpm --filter native android` with the Android SDK and Java 17, or `pnpm --filter native ios` with Xcode on macOS. A native build is needed for OS background tasks. The OS controls execution. Checks also run on startup, resume and hourly while active. Web refreshes depend on provider cross-origin policies.

After clearing distribution rights for the included data and assets, serve `apps/web/dist` over HTTPS to enable installation from a supported browser's menu. On iOS, use Safari's Add to Home Screen action. After the first online visit finishes caching the build, the installed app can reopen offline with its packaged data and saved items. Live feeds still need a connection. To try the production PWA locally, run `pnpm build:web` and then `pnpm --filter web preview` on localhost.

```sh
pnpm check
.venv/bin/python -m unittest discover ml
pnpm --filter native exec expo export --platform all --max-workers 2
pnpm test:app
TZ=UTC REPLAY_FEEDS=1 node tests/app.cjs
```

The last command needs the matching raw cache. Tests cover TypeScript, timing, international forecasts, published fixture parity with SciPy, the exported app in jsdom, training, navigation, slip selection and scoped storage removal. They do not measure OS task delivery, thermal performance or battery use.

## Refreshing a private release

Review [provider terms](THIRD_PARTY.md) first. Back up the current pack and use a separate checkout. These commands refresh football. See [local data](docs/local-data.md) for court models and optional archives.

```sh
pnpm refresh
OPENBLAS_NUM_THREADS=1 .venv/bin/python ml/replay.py
```

Refresh downloads several thousand public inputs, including a large player archive. It needs curl, network access and room for several GB of temporary storage. The gallery of news links is refreshed during this step. Use pnpm train to rebuild models from a matching cache. Preserve the cache for historical replay, as public files change. Update season identifiers, player mappings and source adapters at rollover. The weekly phone job updates current domestic seasons and incorporates completed international fixtures within the rolling two-week schedule. Long offline gaps may need a new release pack.

The release archive is immutable on device. Only recent results, current weights, optional downloaded summaries, forecasts, fixture cache and preferences are persisted. Native storage alternates two generations. A failed fit retains the previous model. The device checks for official XIs during the last 90 minutes while active. Opening a forecast can load recent completed team sheets and kickoff weather. Unavailable inputs fall back to the release pack or an explicit coverage warning.

See [implementation and evaluation](docs/next-version.md) for assumptions, limitations and remaining research.
