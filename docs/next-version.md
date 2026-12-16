# Parisport Vision 0.4.0 implementation and evaluation

The app uses free data and local inference. Computer vision is outside scope. See the [release guide](../README.md) for reproduction steps, coverage and source credits.

## What runs where

1. The workstation refreshes the 2016-onward archive, reconciles sources, compiles appearance, co-start, venue and event-time aggregates and runs a chronological comparison. It exports portable JSON. Keep the matching raw cache for reproducing a specific release.
2. The device reads the bundled archive, merges local updates and fits ratings, a form specialist and a reviewer. Predictions and simulations can run offline. Public network feeds supply optional updates. Weekly refresh is opportunistic and depends on OS scheduling.
3. Domestic forecasts combine two scoring models. International club forecasts run a portable forest of 48 boosted trees trained on all competition pools. National teams use ratings with context, with form retained for review. The choice was made after examining the monthly replay. Future frozen forecasts are the independent test of that choice.
4. Context includes recent matches, availability and confirmed replacements where covered. The review also examines finishing versus chance quality, recovery, travel, projected rotation, lineup surprises, goalkeeper workloads, tactical summaries, standings sensitivity, news, weather, stale inputs and disagreement. Some are informational only.
5. The learned reviewer estimates how often the side preferred by the form specialist fails to win. A separate set of rules converts evidence and model disagreement into a decision. A high alert is a prompt to inspect a forecast. It does not imply a known probability of an upset.
6. The app records the first automatic forecast and later available checkpoints. History counts how many missed results were flagged, how often the flagged top choice won and how the unflagged sample performed. It compares each checkpoint with its own initial forecasts. Manual scenarios do not enter these scores.

## Limits of this release

- Coverage depends on public sources. Results have much deeper history than xG, detailed events, weather, injury and lineup evidence. Some historical national-team results can include extra time. An absent report does not establish availability.
- Positions, recent starts and co-starts estimate XIs and partnerships. Historical name matching is imperfect. Substitution and red-card estimates are population averages. Travel uses city locations. Team-sheet changes and dated news provide observable context. The app does not infer a player's mental state.
- Team ratings share a pool across national competitions and another across international club competitions. There is no learned transfer model between domestic divisions. Table scenarios hold other results fixed and do not implement every tie-breaker, knockout or qualification rule.
- The model comparison runs automatically during release training. Sequence and player-graph models, formal causal estimates, continuous automated model search, and individual warning calibration remain research work. Any new specialist should improve an out-of-time score at comparable coverage before affecting forecasts.
- The 100,000-run setting is a simulation count. It reduces numerical sampling noise and says nothing about forecast accuracy. Physical-device startup time, memory, battery, thermal behavior and OS background execution still need measurement.
- Keep an untouched prospective test across league, horizon and selection rate. Report log loss, calibration and accuracy alongside coverage, including suppressed fixtures. The 95% aspiration remains unvalidated.

## Regularization audit (December 2026)

Score forecasts were over-shrunk: predicted goal differences clustered near zero
and totals sat below observed scoring. A monthly walk-forward replay over six
seasons of public domestic results (about 7,000 out-of-time matches, February
2025 through December 2026) and one over international results since 2016
(about 2,000 out-of-time matches) measured the Poisson penalty directly:

- Lowering the domestic ridge penalty from 10 to 3 and the shared international
  pool penalty from 4 to 1 improved 1X2 accuracy (51.34% to 51.61% domestic on
  ratings alone, 51.88% with the form blend; 61.53% to 62.08% international)
  and log loss, while the regression slope of actual on predicted goal
  difference moved from 1.23 to 1.06 domestic. Ratings remain far inside the
  validation bound. The replay is reproducible with
  `node ml/regularization-replay.mjs` and `--international`.
- A Dixon-Coles low-score dependence term was fitted and rejected on the same
  replay: it raised log loss without improving draw calibration, so independent
  Poisson stays.
- Intercept recalibration to observed goal totals was also tested and rejected:
  the fitted intercepts already matched the weighted training mean. Remaining
  total-goal drift between training and test windows is a property of the data,
  not a fitting bug.
- The 28% domestic form blend and the pool model choices were re-checked on the
  same replay and kept: the blend improved accuracy and log loss over ratings
  alone at every tested weight.

The web app previously shipped the release pack read-only. It now downloads
current-season results, folds in finished schedule games, refits every pool
with the same 28-day holdout as the phone, and persists result deltas in
browser storage. The next release pack retrains with the audited penalties, so
its published evaluation table will differ from earlier releases.
