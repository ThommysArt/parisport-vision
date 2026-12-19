# Football slip validation

Run `TZ=UTC node ml/slip-replay.mjs` with a private release pack. To include the line ranking comparison, set `RAW` to the local Football-Data archive directory containing the 2526 and 2627 season folders. The script runs offline. Keep the pack and CSVs private.

## How to interpret the checks

Domestic ratings and form specialists are fitted monthly on rows strictly before that month. Matches from August 2025 until the snapshot cutoff are processed as whole UTC days. The replay has no historical squad, lineup, news or weather snapshots. It cannot reproduce every warning seen in the live builder.

- The daily replay uses estimated odds only, from 1.30 to 4.00. It compares the top three draft with the shorter automatic selection on days with at least three eligible matches. The event is all legs landing. Reducing the number of legs can itself raise the hit rate.
- The optional line comparison uses historical pre-match Bet365 result and 2.5-goal prices and compatible half-goal spreads. Each strategy ranks the same in-range lines for one selection per match before the automatic selection rules. It tests ranking independently of shortlist length, tie preferences and potential returns. The book estimate uses only prices available in that comparison.
- A separate missing-price check hides both sides of nontrivial half-goal handicaps from the release fixture pack. It compares mean absolute price error for the forecast-only estimate and the estimate from other markets. The two sides of each line are related. This check does not measure a specific bookmaker's alternate prices or the accuracy of predictions.

The forecast and the form model share inputs. The ranking blend is a heuristic, not three independent votes. Replaying a historical season while choosing a strategy is development evidence. No profitability or prospective accuracy claim follows from these checks.
