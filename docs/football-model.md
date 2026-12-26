# Domestic football forecasts

The domestic result model combines team ratings, recent form and a new estimate of how each team performed against the opposition it actually faced. The primary evaluation target is the probability assigned to the eventual result. The update improved log loss on 9,232 subsequent league games. It did **not** improve the number of correct top picks.

## Monthly replay

Eleven Football-Data divisions contributed results from January 2016. Development used August 2020 through July 2024 to compare learning rates, input weights and ensembles. Model selection used historical data and previous versions had already been studied on some of these seasons. Treat this as a retrospective comparison. Prospective results remain necessary.

For the comparison below, freeze each league at the start of each UTC calendar month from 1 August 2024 through 21 December 2026 inclusive. Refit both versions using only earlier dates. The previous version uses the original 72% ratings and 28% form blend in log rates. Both use the same available form adjustments. No bookmaker prices, retrospective news or player reports enter either side. Each test game contributes once.

| Metric | Previous | Updated | Paired difference | Approx. 95% interval |
| --- | ---: | ---: | ---: | ---: |
| 1X2 accuracy | 51.90% | 51.83% | −0.065 pp | −0.371 to +0.241 pp |
| 1X2 log loss | 0.991482 | 0.988522 | −0.002960 | −0.004100 to −0.001820 |
| 1X2 Brier | 0.591361 | 0.589821 | −0.001540 | −0.002234 to −0.000846 |
| Draw Brier | 0.187733 | 0.187497 | −0.000236 | −0.000400 to −0.000072 |
| Over 2.5 Brier | 0.242424 | 0.242069 | −0.000355 | −0.000908 to +0.000198 |
| Both score Brier | 0.246082 | 0.246045 | −0.000036 | −0.000448 to +0.000375 |

Lower loss and Brier scores are better. The three-way Brier sums squared errors across all outcomes per match. The paired intervals use weekly clusters and a normal approximation. Correlation between weeks can make them too narrow. The update missed six more top picks. The observed shifts in accuracy, totals and both-score Brier are small compared with the estimated uncertainty. Ten divisions improved on log loss. Scotland's Premiership worsened by 0.0017.

The full replay follows the release benchmark's convention of average ratings for teams missing at the monthly cutoff. Both versions use the same fallback on those fixtures. The apps require ratings for both teams. Among the 9,143 games meeting that condition, log loss moved from 0.990947 to 0.987958 and accuracy from 51.95% to 51.89%.

## Confidence and coverage

Each row keeps only matches where the updated model assigned at least the threshold to its most likely 1X2 outcome. The rows overlap. Wilson intervals for observed accuracy assume independent matches and exclude selection uncertainty.

| Threshold | Matches | Coverage | Mean forecast | Accuracy | 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 9,232 | 100% | 51.94% | 51.83% | 50.81–52.85% |
| 60% | 2,137 | 23.15% | 70.00% | 71.46% | 69.50–73.33% |
| 70% | 919 | 9.95% | 77.46% | 79.98% | 77.27–82.44% |
| 80% | 270 | 2.92% | 84.65% | 86.30% | 81.68–89.89% |
| 90% | 25 | 0.27% | 91.71% | 92.00% | 75.03–97.78% |
| 95% | 0 | 0% | — | — | — |

The 90% group contains 23 correct picks out of 25. No forecast reached 95%. These data cannot support a 95% hit-rate claim or establish profitability.

## How it works

- The chronological model predicts each team's goals from a decayed league home or away mean, its own attack and the opponent's defensive weakness. Neutral games use the geometric mean of the two league rates. League totals start with 50 pseudo-games and retain 99.8% of their weight after each match.
- Both teams update from pre-match residuals at a gain of 0.03. A measured target weights chance quality 60% and goals 40%. Paired expected goals take priority, then paired pressure rescaled to league goals, then goals alone. Zero is a valid xG observation. The development comparison predates xG coverage, so its independent contribution needs more evidence.
- After the first year of history, a new club or one returning after a gap of more than a year starts from that division's historical entrants. Their first ten matches contribute to a pooled goals-for versus goals-against ratio regularized with 60 pseudo-goals on each side. The initial adjustment is capped at 0.20 in log rates. Previously unseen teams still require a recorded game before they have a rating.
- Development compared 0.015, 0.03 and 0.06 update gains, pressure shares from zero to one and combinations with the incumbent forecast. A Poisson regression on the two log-rate means and half-differences informed the rounded coefficients. The new mean is 0.065 plus 0.30 times the previous mean and 0.45 times the chronological mean. The new half-difference uses 0.54 and 0.58 respectively. Recombine before applying current squad changes. Fewer than 380 training matches or a side with no recent history leaves the previous blend in place.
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
```

The two commands score the frozen specifications on their respective periods. They do not reselect parameters. The comparator reconstructs the previous blend from the shared base, specialist and context inputs. Changes to those shared inputs require rerunning both versions.

## National teams

A separate monthly replay uses [Mart Jürisoo’s international results](https://github.com/martj42/international_results) from January 2016, without ESPN supplementation. The score archive can include extra time. It does not exactly reproduce regulation-only markets or the release pack. On 3,482 games in 2020–23 we minimized 1X2 log loss over the intercept, common log-rate multiplier, strength-gap multiplier and a bounded low-score dependence term. The rounded coefficients in `national.ts` shrink variation in scoring pace while retaining almost all of the relative team strength. Neutral-site adjustments precede calibration and the same form and personnel adjustments apply to both versions.

From January 2024 through November 2026 the replay scored 3,207 games, skipping five that lacked prior ratings. Each fit used only results before that month. Overall accuracy decreased from 60.93% to 60.71%, while log loss improved from 0.85091 to 0.84893 and three-way Brier from 0.49881 to 0.49834. Over 2.5 and both-score Brier improved from 0.23728 to 0.23672 and 0.24112 to 0.23964 respectively.

| Minimum probability | Scored | Coverage | Correct | Mean prediction | Observed accuracy | Wilson 95% interval |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 90% | 213 | 6.64% | 203 | 94.43% | 95.31% | 91.57–97.43% |
| 95% | 90 | 2.81% | 86 | 97.52% | 95.56% | 89.12–98.26% |

The previous model already got 63 of 66 correct at the 95% threshold. The groups overlap and differ between models. These samples cover very few matches and do not establish a future hit rate. The native History screen shows threshold counts and observed accuracy on frozen, settled device forecasts, including misses. A release change can leave multiple model versions in that 90-day history.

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
