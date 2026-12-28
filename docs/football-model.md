# Domestic football forecasts

The current [headline result forecast](result-errors.md) scored 4,891 of 9,232 pre-match results (52.98%) in a replay with historical opening prices. The [updated team model](draw-model.md) alone scored 4,851 (52.55%). [Lead-risk estimates](lead-errors.md) use the team forecast to distinguish a draw from a loss after leading at the break.

## Earlier comparison at `c3f32d0`

The domestic model estimates both scoring pace and the relative strengths of the two teams. It learns from pressure, finishing, results and past expectations against different opponents. On 9,232 subsequent league games it made **55 more correct top picks** than the original release. Of those, 51 came from adding [historical strength and pace](historical-strength.md). The forecast can run without a current match price.

## Monthly replay

Eleven Football-Data divisions contributed results from January 2016. Early experiments used August 2020 through July 2024 to compare learning rates, input weights and ensembles. For the direct result model, coefficient estimation used 18,788 rated forecasts from August 2018 through July 2023 and development checks used another 3,805 through July 2024. The historical price expert used that same development period. We also compared combinations and blending strategies on the later replay itself. Treat the results as retrospective. Selecting changes after viewing these seasons can overstate the improvement.

For the comparison below, freeze each league at the start of each UTC calendar month from 1 August 2024 through 21 December 2026 inclusive. Refit both versions using only earlier dates. The previous version uses the original 72% ratings and 28% form blend in log rates. Both use the same available form adjustments. Only the updated model sees price ratios from previously completed games. Neither uses the target match price, retrospective news or player reports. Each test game contributes once.

| Metric | Previous | Updated | Paired difference | Approx. 95% interval |
| --- | ---: | ---: | ---: | ---: |
| 1X2 accuracy | 51.90% | 52.49% | +0.596 pp | +0.168 to +1.024 pp |
| 1X2 log loss | 0.991482 | 0.982850 | −0.008632 | −0.010689 to −0.006576 |
| 1X2 Brier | 0.591361 | 0.585894 | −0.005467 | −0.006781 to −0.004153 |
| Draw Brier | 0.187733 | 0.187215 | −0.000518 | −0.000749 to −0.000287 |
| Over 2.5 Brier | 0.242424 | 0.241094 | −0.001329 | −0.002033 to −0.000625 |
| Both score Brier | 0.246082 | 0.245906 | −0.000175 | −0.000781 to +0.000430 |

Lower loss and Brier scores are better. The three-way Brier sums squared errors across all outcomes per match. The paired intervals use weekly clusters and a normal approximation. Correlation between weeks can make them too narrow. All eleven divisions improved on log loss against the original release. The evidence for a change in both-score error is weak.

The full replay follows the release benchmark's convention of average ratings for teams missing at the monthly cutoff. Both versions use the same fallback on those fixtures. The apps require ratings for both teams. Among the 9,143 games meeting that condition, log loss moved from 0.990947 to 0.982230 and accuracy from 51.95% to 52.55%.

With seven-day refits over the same dates, the 9,232-game log loss changed from 0.989748 to 0.980072. Accuracy went from 51.72% to 52.48%, 70 more correct selections. The different refit schedules cover the same matches, so they cannot serve as independent replications.

## What went wrong

- Of 4,386 missed picks, 2,343 were draws and another 1,263 were losses by a single goal. No draw ranked first. In the 932 games where draw probability reached 28%, forcing a draw pick would have scored 276 hits versus 384 for the model. At 30%, the comparison was 22 versus 32 in 88 games. These data offer little support for a fixed draw override.
- In 705 misses the selected team led at halftime. In 2,507 it finished with more measured pressure. Those categories overlap. This is post-match diagnosis only. A side chasing the score can generate many chances, so volume alone is hard to interpret.
- Among 1,376 games where no outcome reached 40%, the top choice won 39.4% of the time. The update changed the top choice on 640 games. It corrected 251 calls, lost 196 and missed on both versions 193 times.
- Mean squared error on home minus away goals was 2.598 goals squared, corresponding to a root mean squared error of 1.61 goals. For reference, independent Poisson scores with the same means would give average margin variance of 2.799. This comparison does not imply a bound on accuracy.

## Confidence and coverage

Each row keeps only matches where the updated model assigned at least the threshold to its most likely 1X2 outcome. The rows overlap. Wilson intervals for observed accuracy assume independent matches and exclude selection uncertainty.

| Threshold | Matches | Coverage | Mean forecast | Accuracy | 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 9,232 | 100.00% | 52.71% | 52.49% | 51.47–53.51% |
| 60% | 2,431 | 26.33% | 70.10% | 71.25% | 69.41–73.01% |
| 70% | 1,090 | 11.81% | 77.06% | 79.08% | 76.57–81.39% |
| 80% | 305 | 3.30% | 83.78% | 85.25% | 80.83–88.79% |
| 90% | 12 | 0.13% | 91.01% | 91.67% | 64.61–98.51% |
| 95% | 0 | 0.00% | — | — | — |

The 90% group contains 11 correct picks out of 12. No domestic forecast reached 95%. A small sample at high confidence provides no basis for a 95% hit-rate or profitability claim.

## How it works

- The chronological model predicts each team's goals from a decayed league home or away mean, its own attack and the opponent's defensive weakness. Neutral games use the geometric mean of the two league rates. League totals start with 50 pseudo-games and retain 99.8% of their weight after each match.
- Both teams update from pre-match residuals at a gain of 0.03. A measured target weights chance quality 60% and goals 40%. Paired expected goals take priority, then paired pressure rescaled to league goals, then goals alone. Zero is a valid xG observation. The development comparison predates xG coverage, so its independent contribution needs more evidence.
- After the first year of history, a new club or one returning after a gap of more than a year starts from that division's historical entrants. Their first ten matches contribute to a pooled goals-for versus goals-against ratio regularized with 60 pseudo-goals on each side. The initial adjustment is capped at 0.20 in log rates. Previously unseen teams still require a recorded game before they have a rating.
- Development compared 0.015, 0.03 and 0.06 update gains, pressure shares from zero to one and combinations with the incumbent forecast. A Poisson regression on the two log-rate means and half-differences informed the rounded coefficients. The new mean is 0.065 plus 0.30 times the previous mean and 0.45 times the chronological mean. The initial half-difference uses 0.54 and 0.58 respectively. Fewer than 380 training matches or a side with no recent history leaves the previous blend in place.
- Another model updates five opponent-adjusted ratings. It models pressure difference at two gains (0.115 and 0.018), conversion above pressure at 0.008, and win/draw/loss results at 0.008 and 0.115. Each update subtracts a rolling venue advantage and the teams’ strength difference, then moves the teams in opposite directions by the same amount. Pressure uses the historical shots and corners proxy, falling back to xG then goals when measurements are missing. Results use +1, 0 and −1 so a blowout has no extra weight on those two ratings.
- The direct strength estimate uses a regularized 1X2 log-loss fit with pace fixed. The predictors are a home intercept (zero for neutral sites), half the base log-rate difference and differences in the five ratings. Experiments compared goals, halftime records, pressure, recent results, direct shots and corner counts, and adjustments for dismissals. The selected signals work with existing archives. The coefficient choices use rounded development estimates. The direct estimate has less influence when either team has fewer than five measured games or the two models indicate a close match. Adjust the projected scoring difference at fixed log pace before applying lineup and form changes.
- The [historical price expert](historical-strength.md) estimates strength and pace against past opponents. It adjusts both log rates before game-specific context enters the forecast. Missing or stale history leaves the earlier model in place.
- A Dixon–Coles correction estimates dependence among 0–0, 0–1, 1–0 and 1–1. A single regularized Newton step uses the earlier teams' pre-match rates, a positive-draw prior of 0.05 and prior information of 2,000. The coefficient is bounded at ±0.12. Equal and opposite transfers preserve goal marginals. The grid limits each transfer to 95% of the smaller donor cell. Result, goals, both-score, handicap and exact-score probabilities use the same adjusted grid.
- National-team and international-club model selection stays separate. The independent form challenger, standalone ratings holdout and manual time-step simulator retain their own assumptions. A live simulation is not an evaluation of the pre-match probability grid.

## Reproduce

Use Node 26 and authorized Football-Data CSVs in the layout used by [the downloader](../ml/download.py), covering seasons 1516 through 2627 for the eleven divisions. Updated or corrected source files can change the figures. Runtime imports normally use a [local pack](local-data.md). To replay without a pack, the following commands copy the relevant source into a new disposable directory and provide empty metadata for unused features there. Run from the repository root with the CSVs already in place.

```sh
replay=$(mktemp -d)
mkdir -p "$replay/ml" "$replay/packages/model"
cp ml/domestic-replay.mjs "$replay/ml/"
cp packages/model/*.ts packages/model/package.json packages/model/countries.json "$replay/packages/model/"
ln -s "$PWD/data" "$replay/data"
echo '{"intervals":[]}' > "$replay/packages/model/timing.json"
echo '{"bases":{},"venues":{}}' > "$replay/packages/model/venues.json"
echo '{"cutoff":999999}' > "$replay/packages/model/trees.json"
(cd "$replay" && node ml/domestic-replay.mjs --development)
(cd "$replay" && node ml/domestic-replay.mjs)
(cd "$replay" && node ml/domestic-replay.mjs --weekly)
(cd "$replay" && node ml/domestic-replay.mjs --calibrate) | python ml/calibrate_domestic.py
```

The first three runs score the frozen specifications. The last command requires the ML Python dependencies and refits the direct strength coefficients from early monthly forecasts. It prints estimates for comparison and leaves the deployed settings unchanged. The comparator reconstructs the previous blend from the shared base, specialist and context inputs. Changes to those shared inputs require rerunning both versions.

## National teams

The [national-team error analysis](national-errors.md) compares the original release, the first calibration revision and the updated opponent model. Across 3,207 games played from January 2024 through November 2026, top-pick accuracy moved from 60.93% to 60.71% to **61.33%**. Log loss moved from 0.85091 to 0.84893 to **0.84677**. The latest model got 95 of 99 correct at 95% confidence or higher. That group covers only 3.09% of scored fixtures.

The replay uses [Mart Jürisoo’s international results](https://github.com/martj42/international_results) from January 2016, without ESPN supplementation. The score archive can include extra time. It does not exactly reproduce regulation-only markets or the release pack. The initial calibration used 3,482 development matches from 2020–23. The revised fit combines scoring rates with margins adjusted for opponent and venue over two time periods. The native History screen shows threshold counts and observed accuracy on frozen, settled device forecasts. Its 90-day history can include multiple model versions.

To reproduce, use the same disposable directory as above with an authorized copy of `results.csv` in `data/raw/global`. The source used here ended on 17 November 2026.

```sh
cp ml/national-replay.mjs "$replay/ml/"
python - <<'PY' | node "$replay/ml/national-replay.mjs"
import csv, datetime, json
rows = []
with open("data/raw/global/results.csv", encoding="utf-8-sig") as file:
    for r in csv.DictReader(file):
        if r["date"] < "2016-01-01" or r["home_score"] in ("NA", ""):
            continue
        day = (datetime.date.fromisoformat(r["date"]) - datetime.date(1970, 1, 1)).days
        rows.append([day, r["home_team"], r["away_team"], int(r["home_score"]),
                     int(r["away_score"]), -1, -1, -1, -1, int(r["neutral"] == "TRUE")])
print(json.dumps(rows))
PY
```
