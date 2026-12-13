# Parisport Vision 0.3.0

Parisport Vision is an Expo football forecasting app. The local TypeScript engine fits team ratings and computes market probabilities on the device. It ships with a trained model and a fixture cache. It does not place bets or handle money.

## Use the app

- **Matches** opens today's games grouped by competition. Use the calendar for the next 21 dates, the arrows for one day, or search across the schedule. Kickoffs use local time. Football has 11 domestic leagues. Basketball and tennis are placeholders.
- **Saved** lists starred matches while their fixtures remain in the cache. **Matchup** creates hypothetical pairings between teams in the same league.
- **Bet slip** takes minimum and maximum decimal prices per pick and a match count from 1 to 10. Tap **Build slip** for up to ten ranked matches and open **My slip** for the selected subset. Tap another pick to swap it in. The slip stays in memory while switching tabs. Changing the filters starts a new selection.
- Open a match for the attacking report, game momentum, news, totals, scorer estimates where covered, 1X2, both teams to score, handicaps, 2UP and exact scores. Use **Edit squad** to add an absence or mark a player available for that match. These changes stay on the device.
- **History → Retrain now** refreshes current-season results, schedule and availability, fits each league, and records the last 28 days of held-out results. The latest 60 runs are retained. The app checks for weekly training at startup, on resume and hourly while active. Native builds request a daily [Expo BackgroundTask](https://docs.expo.dev/versions/latest/sdk/background-task/) opportunity. The OS controls execution and overdue training runs on the next app open. Web has foreground checks only.
- **History → Before kickoff** records the first automatic result probabilities within 72 hours of each kickoff. It compares the base and context models on the same completed matches over 90 days. Manual scenarios are excluded. Results are collected during schedule updates, so the scores may lag. Rescheduled matches lose the original entry. Missed outcomes expire after 14 days. Opening an old fixture recalculates its estimates with current weights.
- **History → Release backtest** shows the fixed monthly evaluation, calibration, bookmaker comparison and attack timing check. These have different cutoffs and samples from the device's 28-day reports.

The fixture cache covers UTC days −14 through +20, including recent results for team form. The UI shows 21 local dates, so boundary days can be partial. Navigating dates never fetches a new slate. Missing and stale dates refresh in batches of three. Result and squad downloads are reused for an hour. Failures are reported and fall back to cached inputs. If all result downloads fail, training remains due and automatic retries are throttled for an hour. Native storage alternates two generations. A failed fit keeps the prior ratings.

## Bet slip methodology

The builder reads DraftKings prices from the same ESPN schedule as the match list. It converts listed American odds to two-decimal prices before applying inclusive filters. **Refresh** checks upcoming matchdays in the next week and any later dates with prices inside the cached schedule. Each date has a 15-minute refresh cooldown. Prices expire after 48 hours. New offers and postponements may take time to appear.

The app considers pre-match home, draw and away results, over and under goals and supported half-goal handicaps. Whole and quarter lines are excluded because they can push or split the stake. It uses the highest adjusted model probability per fixture, sorts by probability, breaks ties by higher price then earlier kickoff, and selects the requested number. Without enough eligible matches the builder explains the shortfall. No odds are inferred from the model. Combined odds are the product of individual prices and may differ from a sportsbook quote. This ranks probability rather than expected profit. No bet is submitted.

## Development

Use Node 24.15+ and pnpm 10.33.2. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Use `pnpm web` for the web app, `pnpm --filter native android` with the Android SDK and JDK 17, or `pnpm --filter native ios` on macOS with Xcode. Use a native build to test OS scheduling. Web refreshes depend on each provider's cross-origin policy. To regenerate the app icon and Android foreground from the SVG, run `node apps/native/assets/render.mjs`.

### Verify

```sh
uv venv --python 3.13
uv pip install -r ml/requirements.txt
pnpm check
.venv/bin/python -m unittest discover ml
pnpm --filter native exec expo export --platform all --max-workers 2
pnpm test:app
```

The Python checks include SciPy parity on every published fixture. The app tests run the exported web bundle in jsdom, including offline manual training and an overdue weekly run. With a matching raw cache, run `TZ=UTC REPLAY_FEEDS=1 node tests/app.cjs` to exercise the CSV and squad adapters. These tests do not simulate OS background scheduling.

### Build a new release snapshot

```sh
pnpm refresh
OPENBLAS_NUM_THREADS=1 .venv/bin/python ml/replay.py
```

Refresh needs curl and internet. It downloads release inputs into ignored storage under `data/raw`, fits the model, runs the backtests and writes the snapshot and [SHA-256 manifest](ml/sources.json). Use `pnpm train` to reuse an already downloaded cache for today's UTC date. Preserve the matching raw files privately for replay since upstream sources change in place. The release builder reads seasons 2021–22 through 2026–27 to cover the earliest monthly training window. Update the season list, team IDs and player adapters at rollover. The phone only downloads the current season's results. Rebuild the app for new bundled player aggregates, historical event profiles or competition mappings.

## Model and evaluation

The 12 December 2026 snapshot fits 16,752 completed matches in 11 leagues over four full July–June seasons and the current season to the prior day. It contains 269 domestic fixtures. No bookmaker odds enter training.

1. Fit independent Poisson scoring rates by league with home and away intercepts and L2-regularized attack and defensive weakness coefficients. Use a 210-day half-life, an additional recent-form boost with a 14-day half-life and penalty 10. When both sides have stats, blend goals with 32% league-rescaled attacking output from shots, shots on target and corners. This proxy cannot measure off-ball pressing or recoveries.
2. Apply capped adjustments for reported absences, possible red-card bans, international duty, recent domestic results outside the fit, European competitions, scoring streaks and Fantasy Premier League form. Adjustments decay or expire. Missing reports leave uncertainty. These rules lack historical lineup labels and are evaluated prospectively on the device. They are excluded from the monthly and 28-day backtests.
3. Integrate the joint score distribution for the markets. Half-goal handicap and total lines avoid pushes. 2UP uses the reflection principle under uniformly ordered goals conditional on the final score. Early payout includes outright wins. Both teams may qualify. There is no independent event-level payout validation.
4. Scorer rates use league goals per appearance with one goal and ten appearances of shrinkage, scaled by the team's forecast and recent scoring. Up to five eligible players per team are included for Real Madrid, Barcelona, Manchester City and Liverpool. Known absentees are removed. Minutes and confirmed starts are unavailable.
5. The attack projection distributes projected goals over 18 five-minute intervals using a league half split and recent attack and concession events. A strong prior limits sparse samples. Live commentary updates once a minute while the match is open after kickoff. Shots, corners and goals contribute signed pressure that fades over five minutes. The latest pressure shifts the short-term projection. Reported goals are marked. Commentary may be delayed or goals-only. The other market probabilities remain pre-match estimates.

Monthly walk-forward testing from August 2025 used 5,244 games. The new base model reached 51.01% 1X2 accuracy, 1.00171 log loss and 0.24410 over-2.5 Brier score. The previous 730-day model reached 50.69%, 1.00393 and 0.24602. Normalized average pre-match odds performed better on the 5,243 matched games. This small improvement over the previous model does not demonstrate a betting edge. Lower log loss and Brier scores are better.

Training and replay also print paired 95% bootstrap intervals using 10,000 resamples of entire calendar weeks. For the new model minus the previous one, the accuracy interval spans −0.15 to +0.78 percentage points. The direction of that change is uncertain. The intervals for log loss (−0.00360 to −0.00089) and Brier score (−0.00251 to −0.00133) favor the new model on this sample. Weekly resampling preserves within-week dependence but cannot account for all longer-term correlations or model selection.

The event parser reproduced 824 goals across 261 completed matches with commentary. The second week of the sample helped tune the timing prior, so the timing check is exploratory. Matching goal markers tests ingestion, not the accuracy of future momentum.

## Data and rights

[Football-Data](https://www.football-data.co.uk/data.php) supplies league results, match statistics and benchmark odds for prediction use. ESPN public feeds supply schedules, recent cups, events and club badge URLs. [Fantasy Premier League](https://fantasy.premierleague.com/) and [Transfermarkt](https://www.transfermarkt.com/) supply availability and form information. Public feed formats and coverage can change. Wikipedia club season tables by their contributors are aggregated and transformed under [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/). The [source manifest](ml/sources.json) identifies the original pages and hashes. Review provider permissions and club marks before redistribution or commercial use.
