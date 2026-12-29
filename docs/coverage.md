# Winner accuracy at 80% coverage

The test asks whether the model predicts one correct outcome at least 95% of the time on at least 80% of the schedule. In football a draw is a separate outcome. The ranking uses the largest pre-match probability, with input order breaking ties. For each row, keep the first 80% of the eligible schedule, rounded up. Missing forecasts still count in that denominator. Only after ranking do we compare the picks against results.

| Sample | Eligible | Issued | Right overall | Right at 80% | Accuracy at 80% | Needed at 95% |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Domestic football](result-errors.md) | 9,232 | 9,232 | 4,900 | 4,194 / 7,386 | 56.78% | 7,017 |
| [National teams](national-errors.md) | 3,212 | 3,207 | 1,969 | 1,714 / 2,570 | 66.69% | 2,442 |
| [International clubs](club-expert.md) | 1,619 | 1,619 | 891 | 762 / 1,296 | 58.80% | 1,232 |
| [NBA](nba-experts.md) | 3,701 | 3,693 | 2,526 | 2,107 / 2,961 | 71.16% | 2,813 |
| [ATP](tennis-experts.md) | 1,113 | 1,113 | 749 | 625 / 891 | 70.15% | 847 |
| [WTA](tennis-experts.md) | 934 | 925 | 624 | 514 / 748 | 68.72% | 711 |
| Pooled ranking | 19,811 | 19,789 | 11,659 | 10,050 / 15,849 | 63.41% | 15,057 |

The pooled row ranks all six samples together. Ranking each sport separately retains 15,852 forecasts and gets 9,916 right. The pooled ranking can retain more two-outcome sports. The selected share is a retrospective benchmark. A fixed probability cutoff on a future schedule can cover a different share.

**The 95% target failed by 5,007 picks.** Even if we could move every correct call into the pooled selection, the current predictions have only 11,659 correct calls in total. Filtering alone cannot close that gap. The 116 picks at or above 95% confidence were correct 111 times. They cover just 0.59% of the full schedule.

## Failure analysis

- Of 8,130 missed forecasts, 3,420 were unexpected draws and 18 were incorrect draw calls. In the remaining 4,692, the other side won. Of the 22 unissued forecasts, five lacked national ratings, eight were NBA exhibitions without franchise history and nine lacked both a tennis service comparison and paired ranks.
- Most of the domestic misses came from uncertain fixtures. Excluding missing ratings and first-ranked draws, games without a 45% favorite accounted for 1,903 misses in 3,249. When the draw estimate was at least 28%, always calling a tie would have scored 882 of 2,978 compared with 1,248 for the actual forecast.
- Among international clubs, 135 of 252 disputed favorites missed. The exposure and pace correction recovered ten net picks there. National qualifiers and friendlies required different goal rates. Forcing extra draws around parity damaged the winner forecast.
- NBA scoring and win ratings conflicted in 384 games outside the earlier categories, including 157 misses. Tennis had 292 prior misses in 657 close contests with two service profiles. Updating recent form and calibrating ranking gaps recovered 14 net picks there. The NBA schedule and tennis rank alternatives also recovered 392 previously unscored fixtures and got 267 right. They withhold totals where there is insufficient evidence.
- A separate rolling experiment used earlier months to recalibrate confidence by sport, scenario, and competition. It got 10,071 of the highest-ranked 15,849 right, but raised mean squared error for predicting a correct pick from 0.22030 to 0.22056. It lost seven in domestic football and two on the rated national-team sample. We kept the raw pre-match ranking.

These are historical comparisons with model selection across repeated attempts. The source windows differ by sport. They include the domestic sample from August 2024 through December 21, 2026, national fixtures from January 2024 through November 2026, clubs from August 2025 in the December 27 pack, three NBA seasons and October–December singles samples across three years. They omit the ten additional offline divisions, overlapping weekly replays, halftime scenarios, and separate app replays. Historical opening prices and availability can differ from live data.

## Reproduction

Use the linked replay instructions for each source and the shared [local data](local-data.md) setup. Keep provider inputs and row exports outside source control. Use the same frozen inputs across revisions. The commands below assume a temporary output directory, the [national archive](football-model.md#national-teams) with tournament labels, the NBA opening sample, and the annual tennis form exports.

```sh
node ml/domestic-replay.mjs --predictions | node ml/result-errors.mjs --halftime > "$out/domestic.json"
node ml/national-replay.mjs --predictions --all < "$out/nations.json" > "$out/national.json"
node ml/club-replay.mjs --predictions > "$out/clubs.json"
NBA_OPENINGS="$out/openings.json" node ml/nba-experts.mjs --predictions --all > "$out/nba.json"
python - "$out" <<'PY'
import json
from pathlib import Path
import sys
out = Path(sys.argv[1])
games = [json.loads(line) for year in range(2024, 2027)
         for line in (out / f"form-{year}.jsonl").read_text().splitlines()]
for tour in ("ATP", "WTA"):
    (out / f"{tour}.json").write_text(json.dumps([g for g in games if g["tour"] == tour]))
PY
node ml/coverage.mjs "$out/domestic.json" "$out/national.json" "$out/clubs.json" "$out/nba.json" "$out/ATP.json" "$out/WTA.json"
```

The same ranking logic runs in the web and native football history panels on the first automatic predictions recorded on that device. That journal measures settled local forecasts only, so it will differ from the schedule replay.
