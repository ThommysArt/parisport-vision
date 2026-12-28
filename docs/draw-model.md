# Domestic draws and changes after halftime

The previous model (`c3f32d0`) underestimated the number of draws, particularly early in the season and in January. Among 2,776 games in August, September and January, it assigned an aggregate 665 expected draws. There were 743. The [updated model](../packages/model/drawModel.ts) raises that expectation to 697. Correct top picks in these months rose from 1,402 to 1,412. The association with the calendar does not establish a cause.

## How the evidence enters the forecast

Each team has a 150-day weighted history of attacking pressure, pressure conceded, the sign of the halftime lead and the change in result from halftime to full time. A team that trailed and then drew has a change of +1. A team that trailed and won has +2. Two neutral observations shrink estimates when histories are short. Only complete earlier matches with valid halftime and pressure records enter this update. The current fixture's halftime score and prices stay out of it.

The correction estimates three quantities.

- The relative scoring rates account for days since each team's last qualifying match, season timing and the difference in historical second-half recoveries. Strong comebacks already contribute to the ratings through results. The fitted negative coefficient tempers that effect.
- A separate pace estimate responds to both teams' historical pressure. Adjusting relative strength by itself preserves the total. The pace correction is capped at ±0.12 in log goals.
- A low-score correction moves probability between 0–0 and 1–1 on one side and 1–0 and 0–1 on the other. The adjustment depends on the gap between the teams, their pressure margins, the product of their halftime records and the calendar. The score grid preserves probability mass and both teams' goal marginals.

The app skips this step on neutral grounds, on dates already covered by the training window, when a side lacks usable observations or when either side's last observation is over 180 days old. These fallbacks leave the previous team model in place.

## Matched evaluation

The [domestic replay](football-model.md#monthly-replay) uses 15,560 development forecasts from August 2020 through July 2024. We compared team draw frequencies, goalless first halves, halftime outcomes, pressure, score reversals, fixture dates and different decay rates. The win-gap and low-score coefficients were fitted on development results with a ridge penalty on three-way log loss. Pace was estimated separately from goal counts. Selection and rounding were informed by inspecting the later replay, so these results are retrospective.

Monthly refits on the same 9,232 subsequent games through December 21, 2026 produced the following changes. Lower loss and Brier scores are better.

| Measure | Previous | Updated |
| --- | ---: | ---: |
| Correct | 4,846 | 4,851 |
| Accuracy | 52.49% | 52.55% |
| Log loss | 0.982850 | 0.981837 |
| Three-way Brier | 0.585894 | 0.585246 |
| Draw Brier | 0.187215 | 0.186964 |
| Over 2.5 Brier | 0.241094 | 0.240858 |
| Both score Brier | 0.245906 | 0.245806 |

Of 178 changed picks, 62 corrected a miss and 57 lost a hit. Just three draws became the most likely outcome and one of those was right. The main gain is in probability calibration. Among fixtures with both teams rated at the monthly cutoff, 4,810 of 9,143 were correct. No prediction reached 95% confidence.

| Season starting | Matches | Correct before → after | Log loss before → after |
| --- | ---: | ---: | ---: |
| 2024 | 3,790 | 2,020 → 2,018 | 0.976320 → 0.976023 |
| 2025 | 3,761 | 1,937 → 1,936 | 0.991030 → 0.989337 |
| 2026 through Dec 21 | 1,681 | 889 → 897 | 0.979273 → 0.978164 |

Log loss improved in nine of eleven divisions. Germany and the English Championship regressed. Italy gained nine correct picks and the Netherlands and Scotland each lost three. The approximate weekly cluster interval for the accuracy change was −0.17 to +0.28 percentage points, so the small gain could be noise.

With seven-day refits over these same dates, correct calls rose from 4,845 to 4,864 (52.48% → 52.69%), with 76 corrections and 57 losses. Log loss fell from 0.980072 to 0.978846. All three seasons gained correct calls. These schedules cover the same matches.

## Reproduction

Run the following from the [disposable replay directory](football-model.md#reproduce) once with the sources from `c3f32d0` and once with the current sources, using identical CSVs. The offline client tests cover missing inputs, look-ahead, neutral grounds and total preservation.

```sh
node ml/domestic-replay.mjs
node ml/domestic-replay.mjs --weekly
```
