# Web screen audit

The web app switches views within a single page. This review follows the navigation and detail states. See the [native audit](native-ux.md) for Expo Router screens.

## Findings by screen

| View | What took space or made the task harder | Changes and checks |
| --- | --- | --- |
| Navigation, loading and failures | Repeated header spacing left less room for every page. | Tighten the shared header and page gutters. Retain status text, loading feedback and recovery actions. |
| Matches · Games and Results | Filters and large tickets pushed even the first match down. | Group filters, shorten tickets and add a search clear action. Keep date controls where the list uses the selected date. |
| Matches · Leagues, Warnings, Shortlist and Saved | The day selector appeared on cross-date views. A league could lead to a single day with no games. | Omit irrelevant date controls. Open the full fixture window from the league directory. Keep empty states and save controls. |
| Football · Review | A large photo, team labels and separate probability blocks occupied most of a phone screen. | Use a shallower header, comparable probability bars and a split layout on larger screens. Keep the fixture context visible while reviewing details. |
| Football · Teams | Full squad tables dominated the page. | Keep the pitch and provide expandable rosters. Check both teams and the path back to Review. |
| Football · Simulate | Scenario controls were stacked above the forecasts. | Put each side's score and scoring rate together. Keep minute shortcuts, labelled steppers, reset and calculation feedback near the output. Move less frequently changed inputs below the primary results. |
| Football · Markets | Independent market panels ran in a long column on wide screens. | Arrange panels in a responsive grid. Preserve lines, prices, selections and slip actions. |
| Football · final report and replay | Past results competed with current model scenarios. | Separate Report from analysis, keep the final score in view and put the section selector above the chart. Show the flow chart with Stats. |
| NBA and tennis · schedule, results, saves and archive | The board repeated spacing around sport, tour, search and date controls. The first fixture could appear selected before opening it. | Compact the controls and tickets, indicate actual selection and keep archive search and the point-log filter available. |
| NBA and tennis · Overview, Stats, Simulate, Markets and Tactics | Scenario effects persisted when switching tabs without an obvious way to revert. | Show the active scenario and reset across tabs. Share compact headers and comparison rows. Check both tennis and basketball controls. |
| NBA and tennis · finals, players, timeline and points | Final reports repeated the matchup. The chart preceded unrelated detail. | Show one final header, move flow into Stats and keep player, timeline and point-log navigation accessible. |
| Matchup · football | Selector state could change while choosing the other team. Results began below a tall form. | Keep selections independent, allow swapping sides and retain the venue choice. Reuse the shorter match header for output. |
| Matchup · NBA, ATP and WTA | Separate rows for each participant and action consumed the small-screen viewport. | Use a responsive picker layout with explicit side swapping. Keep tour and match format controls. |
| Bet slip · football, mixed, NBA and tennis | Odds guidance and filter rows pushed actions and the resulting draft down. | Group related filters, disclose additional pricing guidance on demand and compact the sport builders. Keep the assessment and selected picks reachable. |
| History | Repeated benchmark labels and methodology competed with results. | Use responsive comparisons and a disclosure for the methodology. Keep sample context available. |
| Settings | Storage details and appearance controls formed one long list. | Use available width for grouped settings and storage details. Check light and dark themes and retain cleanup confirmations. |

## Layout measurements

These are CSS pixels at 390 × 844, at the top of the document. Offsets measure distance to the top of the named element. Document heights include the entire page. Both runs used the same synthetic fixtures and default controls.

| Measurement | Before | After |
| --- | ---: | ---: |
| Matches · first ticket offset | 434 | 353 |
| Football · match header height | 380 | 182 |
| Simulate · score control offset | 845 | 510 |
| Simulate · results offset | 1,512 | 650 |
| Markets · document height | 2,884 | 2,574 |
| NBA · detail document height | 1,337 | 1,177 |
| Football bet slip · build controls offset | 486 | 325 |
| Football matchup · output header offset | 569 | 446 |
| Settings · document height | 1,670 | 1,375 |

The local layout check rendered DOM and styles captured from the offline web test in Chromium. It covered 42 states at 320, 390, 768, 1024 and 1440 pixels wide, each 844 pixels tall. No document exceeded its viewport width. Horizontal strips and tables can scroll within their containers. Static measurements do not check gestures, focus or live provider content. Longer names, accessibility settings and real data can change the heights.

Run `pnpm build:web` and `pnpm test:web` after preparing the test fixtures for interaction checks. For visual review, open a football fixture at phone width, switch to Simulate, change the minute and score and reset. Check a completed game's report and current scenario separately. At desktop width verify that selecting a fixture keeps the board accessible. Switch sports, edit a scenario, visit Markets and verify that reset restores the default state.
