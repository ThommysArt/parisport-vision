# International club forecasts

The latest [club model](../packages/model/club.ts) got **891 of 1,619 results right (55.03%)**. Its largest gain came on 252 games where the trees and opponent ratings disagreed. It picked 117 correctly, up from 107. Outside that group the update lost three net picks. In total 50 errors were fixed and 43 correct predictions were lost.

## Which games cause errors?

Each game appears once, in the first applicable pre-match category. Uneven exposure means that one team's weighted appearances plus one exceed three times the other's. Unusual pace means the absolute sum of the two adjusted pace estimates exceeds half a goal.

| Category | Games | Correct before → after | Missed draws |
| --- | ---: | ---: | ---: |
| No combined rating | 135 | 69 → 69 | 38 |
| Opposing ratings | 252 | 107 → 117 | 51 |
| Uneven exposure | 485 | 288 → 288 | 101 |
| Unusual pace | 279 | 158 → 156 | 56 |
| Other rated clubs | 468 | 262 → 261 | 105 |

All 351 draws went unpicked. Of the 377 other errors, 223 were decided by one goal and 154 by two or more. Final margins are diagnostics only.

## Coverage and validation

The top 80% slice retains 1,296 games, rounding up. Each model orders predictions by the largest of the three pre-match probabilities. Ties keep fixture order. The slice rose from 750 to **762 correct (58.80%)**. Even an oracle keeping every correct call and discarding only errors could get at most 891 of those 1,296 right (68.75%) with these picks. Two forecasts reached 95% confidence. Both were correct but represented 0.12% of the schedule.

On the same full test as the earlier comparison below, log loss fell from 0.97138 to 0.96705 and three-way Brier fell from 0.57686 to 0.57372. Over 2.5 Brier fell from 0.23824 to 0.23627 while both-score Brier rose from 0.24842 to 0.24850. In 2025 the model gained four picks but log loss rose from 0.95500 to 0.95648. In 2026 it gained three and log loss fell from 0.97800 to 0.97133.

## Regulation outcomes for extended knockout games

The 1,619-game comparison above covers fixtures tagged `STATUS_FULL_TIME`. Ending the replay there removes games that continued to extra time or penalties. In the same window the December 27 archive has 54 such games. The unchanged model got **9 of 54** right. At the end of regulation 32 were draws, 12 were home wins and 10 were away wins. Adding these games gives **900 of 1,673** correct (53.80%), including **771 of 1,339** in the most confident 80% (57.58%). All 1,619 original probabilities and labels stayed identical.

For the 18 standalone matches the regulation result had to be a draw. The other 36 were second legs. Consider a team that lost 2–0 away. To force the tie beyond regulation it must win the return match by two goals in 90 minutes. The replay verifies the reversed first leg against each team's final and aggregate scores. Ambiguous or contradictory fixtures stop the import. These labels support winner evaluation only. The replay leaves training rows, recorded scores and totals untouched. Extra time and shootouts never enter the pre-match inputs.

Use the same frozen forest and pack as the full-time comparison with the matching global archive. The optional export includes the original fixtures, so replace the standard club file in a pooled audit to avoid double counting.

```sh
python ml/club_regulation.py | node ml/club-replay.mjs --predictions --regulation > "$out/extended-clubs.json"
node ml/coverage.mjs "$out/extended-clubs.json"
```

## Exposure and pace specialists

Many clubs outside the domestic archive have relatively few recorded matches. A broad history can proxy both competition level and archive coverage. Treat the effect as specific to these sources. The exposure expert computes log(1 + weighted appearances) with a 1,800-day half-life across the domestic and international network. The pace expert compares each historical total with 2.4 × cosh(adjusted margin / 2), capping both at six. Its weighted residual is shrunk by adding eight matches of zero residual to the denominator. The model compares the two exposures, adds both pace effects, and caps the total's log adjustment at ±0.45.

We compared market-derived and pressure-derived historical margins, separate win ratings, short-term trends, opponent spread, competition exposure and pace. Score likelihood and result loss favored different adjustments. The deployed coefficients compromise between the two on 4,703 rated development games from January 2020 through July 2025. Correct calls there rose from 2,536 to 2,557. We examined later results during selection, so this evidence is retrospective. The replay uses the same monthly cutoff and data as below. Add `--predictions` to `node ml/club-replay.mjs` to export the dated probabilities, primary categories and outcome labels for the coverage audit.

## Earlier comparison at `d5d6e5b`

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
