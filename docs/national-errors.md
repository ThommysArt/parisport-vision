# Why national-team forecasts miss

On the same 3,207 international matches, the new forecast got **1,967 results right (61.33%)**. That adds 13 correct picks over the original ratings and 20 over the first calibration revision. It corrected 36 misses from the first revision and lost 16 previously correct picks. About half the remaining errors came on games where no outcome had a 50% chance.

## What went wrong

The first revision picked a draw only four times. Of the 736 matches that finished level, it identified two. Top-pick counts alone can mislead because a 30% draw probability is often appropriate even when another result has a 36% chance. A more useful signal emerged when the two teams were nearly equal. During development, the new opponent ratings with constant low-score dependence assigned 78.4 expected draws to 259 such games. There were 90 draws. A trial correction raised that expectation to 90.6. In the later sample the corresponding estimates were 73.7 and 84.9 out of 246 games, with 82 actual draws. It helped estimate draw frequency but harmed top picks, so it remains an experiment.

Another signal came from schedule strength. On 138 later matches, the goal model and the separate rating of margins against common networks of opponents favored opposite sides. The first calibration revision got 44 correct in that subset. The new model got 64 correct. It remains a difficult group.

| Later sample | Games | Correct with first revision | Correct now | Accuracy now |
| --- | ---: | ---: | ---: | ---: |
| Opposing ratings | 138 | 44 | 64 | 46.38% |
| Near level | 246 | 77 | 94 | 38.21% |
| Neutral venue | 1,111 | 634 | 644 | 57.97% |
| Home venue | 2,096 | 1,313 | 1,323 | 63.12% |
| High recent margin variation | 1,935 | 1,210 | 1,218 | 62.95% |
| Lower recent margin variation | 1,259 | 730 | 741 | 58.86% |
| Highest probability below 50% | 1,085 | 453 | 473 | 43.59% |
| Highest probability 50% to below 70% | 1,143 | 662 | 662 | 57.92% |
| Highest probability at least 70% | 979 | 832 | 832 | 84.98% |

Groups overlap. Both models use the same fixtures in each row. The probability bands use the new forecasts. Near level means an absolute blended half log-rate difference below 0.05. High variation means that at least one side had a standard deviation of two goals or more in its last ten signed margins before the monthly cutoff. This comparison required five prior matches each, excluding 13 fixtures. Teams who regularly play opponents of widely different strengths can have highly variable scores and still be predictable. These results give no reason to apply a blanket penalty for volatility.

Of 1,240 misses, 734 were actual draws, one was a predicted draw that ended decisively and 505 went to the opposite winner. The model assigned 726.2 expected draws across the sample but made a draw its top pick only three times. Only 50 results had a forecast probability under 10%. Summing the probability of all outcomes in that tail across fixtures gave an expectation of 67.5. Most misses occurred on plausible outcomes. This archive cannot establish whether a specific upset came from tactics, lineups, red cards or finishing luck.

## What changed

The app now fits two networks of opponent-adjusted ratings on earlier results. Each match constrains the difference between the two teams' strengths plus a shared home advantage on non-neutral dates. Transform the signed goal margin `m` to `2 × asinh(m / 2)` so that extreme scorelines have diminishing influence. Minimize weighted squared residuals with a 0.05 ridge penalty on team strengths. The two fits use 365-day and 1,460-day weight half-lives. Their mean balances recent changes with evidence from infrequent meetings across regions.

The original goal model supplies the pace and half of its log-rate difference enters the new estimate of relative strength. In code, let `g = log(home / away) / 2` and let `r` be the average fitted margin including the applicable venue advantage. The blended gap is `0.5 × g + 0.25 × r`. Lineup and form adjustments enter once after the blend. The app retains a constant low-score dependence of 0.12. The experimental alternative increases the term from 0.12 by `0.23 × exp(−0.5 × (adjustedGap / 0.04)²)`. This redistributes mass among 0–0, 1–0, 0–1 and 1–1 while preserving both scoring marginals. Missing opponent ratings use the first calibration revision.

Development compared raw, capped and smoothly compressed margins, win/draw/loss ratings, single and dual decay periods and several draw correction widths. A dual-period model improved development log loss over either one-year or four-year ratings alone. The narrow draw adjustment added 16 correct picks in development but lost three against the same network without that adjustment in the later sample. It improved later draw calibration in balanced games and slightly lowered overall log loss. The loss of accuracy in two further historical comparisons argued against shipping it. Both-score error rose slightly versus the first revision.

## Comparison

| Model | Development correct / 3,482 | Later correct / 3,207 | Later log loss | 1X2 Brier | Over 2.5 Brier | Both-score Brier |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original ratings | 2,134 | 1,954 | 0.85091 | 0.49881 | 0.23728 | 0.24112 |
| First calibration revision | 2,127 | 1,947 | 0.84893 | 0.49834 | 0.23672 | 0.23964 |
| Opponent ratings with constant dependence (selected) | 2,131 | 1,967 | 0.84677 | 0.49690 | 0.23568 | 0.23985 |
| Opponent ratings with draw correction (experiment) | 2,147 | 1,964 | 0.84652 | 0.49672 | 0.23568 | 0.24018 |

The new model added five, three and five correct results over the original in 2024, 2025 and 2026 respectively. Clustering paired differences by 33 active calendar months gives approximate 95% intervals of −0.10 to +0.91 percentage points for accuracy and −0.00800 to −0.00028 for log loss versus the original. These intervals use a normal approximation and omit dependence between months and model-selection uncertainty. The accuracy difference could be noise.

## Did this transfer to other years?

A separate check used the same public archive and earlier periods with the same monthly fitting procedure. The first historical comparison informed the decision to keep the graph without an extra draw correction. The second comparison followed that decision, with no parameter changes. It also favored the graph. The three extra correct results in that period are a small difference.

| Evaluation period | Scored | Original correct | Selected correct | Experimental correct | Log loss, original → selected |
| --- | ---: | ---: | ---: | ---: | ---: |
| January 2004–November 2006 | 2,669 | 1,587 | 1,601 | 1,583 | 0.87252 → 0.86503 |
| January 2013–November 2015 | 2,809 | 1,673 | 1,676 | 1,666 | 0.89071 → 0.88893 |

## How close is 95%?

| Minimum probability | Correct | Coverage | Observed accuracy | Wilson 95% interval |
| --- | ---: | ---: | ---: | ---: |
| All | 1,967 / 3,207 | 100% | 61.33% | 59.64–63.01% |
| 80% | 494 / 544 | 16.96% | 90.81% | 88.09–92.96% |
| 90% | 205 / 218 | 6.80% | 94.04% | 90.07–96.48% |
| 95% | 95 / 99 | 3.09% | 95.96% | 90.07–98.42% |

These rows overlap and the intervals assume independent matches. Reaching 95% across all fixtures would require 3,047 correct picks. Even fixing all 734 missed draws without losing any correct picks would bring this replay to 84.22%. The 99 high-confidence predictions provide too little evidence to promise a future hit rate.

## Reproduction and limits

Use the [national replay commands](football-model.md#national-teams) with the current source, including the latest `national.ts`, `specialists.ts` and `review.ts`. Add `--development` to the Node command for 2020–23. The default comparison covers January 2024 through November 2026. Every month uses results strictly before its first UTC date, including only results since January 2016. Five later games lacked a prior rating and were skipped. The archive can include extra time, and the sample lacks the live context and private release pack.

For historical comparisons, use disposable copies of the same scripts. For 2004–06 replace the start of history in the CSV filter and `fit.ts` with 1996-01-01. In `ml/national-replay.mjs`, change the default start and exclusive end to 2004-01-01 and 2006-12-01. For 2013–15 use 2005-01-01, 2013-01-01 and 2015-12-01 respectively. Keep the remaining model settings identical. The older comparisons excluded 23 and 25 games respectively for missing ratings.

The study reused historical seasons that informed earlier revisions. We examined later errors during diagnosis. Treat comparisons as retrospective. Further validation should use newly settled predictions frozen before kickoff and track the same bands and failure groups.
