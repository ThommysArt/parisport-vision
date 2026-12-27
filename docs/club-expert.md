# International club forecasts

Clubs play relatively few international games. A team facing a particularly tough domestic schedule can look ordinary in the standings and have only a handful of international results. The new comparison puts both schedules into one network, using the same team names as the fixture feed. In the December 27 pack, 118 of 338 domestic clubs also had cross-border history. Missing aliases limit those connections.

The [network solver](../packages/model/national.ts) learns team differences and a venue effect from earlier games. It averages one-year and four-year half-lives, limits the influence of blowouts and removes home advantage for neutral matches. The club model excludes national teams. Domestic prices have no role in this network.

The [club forecast](../packages/model/club.ts) estimates the log scoring gap from the boosted trees, base goal ratings, venue and opponent-adjusted margin. We fitted these coefficients jointly with scoring pace and low-score dependence by penalized score likelihood on 4,703 rated games from January 2020 through July 2025, using trees frozen at January 2020 and monthly ratings. We compared several specifications on both periods. The later results are retrospective.

## What the tests found

From August 1, 2025 through December 26, 2026, we froze the trees at August 1 and refitted the other components at the start of each month. The app used 11,273 international club results and 41,502 domestic results across the entire archive, with the training cutoff applied separately for each forecast. No current news, lineups, injury reports or live events enter this comparison.

| Measure | Previous policy | Updated policy |
| --- | ---: | ---: |
| Correct across all 1,619 games | 863 (53.30%) | 884 (54.60%) |
| Three-way log loss | 0.98289 | 0.97138 |
| Three-way Brier | 0.58450 | 0.57686 |
| Over 2.5 Brier | 0.23824 | 0.23824 |
| Correct when trees and network disagreed | 91/252 | 107/252 |

The update corrected 69 misses and lost 48 correct calls. Of 1,484 games with both specialists, 815 were correct. The 135 remaining games retained the prior fallback and scored 69 hits. All 351 draws went unpicked, and neither policy reached 95% confidence on a match.

The fitted pace model made over 2.5 Brier worse on the rated subset (0.23734 to 0.24001). Keeping the tree total and redistributing it between teams retained all 21 extra picks, restored the total error and improved result log loss. The two sides then receive their context adjustments once. Review flags opposing favorites.

With an authorized pack and the matching frozen forest from `ml/trees.py`, run `node ml/club-replay.mjs` for the paired comparison. The script uses the same cold-start convention as `ml/evaluate.mjs`. The app itself requires ratings for both teams.
