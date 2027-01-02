#!/usr/bin/env bash
# Inputs from docs/event-accuracy.md and the matching run-experts.sh output.
set -euo pipefail
umask 077
inputs=${1:?Supply the event replay directory}
previous=${2:?Supply the matching run-experts.sh directory}
providers=${3:?Supply the private provider cache}
dest=${4:?Supply a new output directory}
python=${PYTHON:-python}
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
mkdir "$dest"
"$python" ml/phase_sources.py "$providers" > "$dest/snapshot.json"
if ! cmp -s ml/phase-snapshot.json "$dest/snapshot.json"; then
  echo "Provider archives differ from the benchmark snapshot" >&2
fi
fixtures=("$inputs"/{prior,dom,nat,club}.json)
"$python" ml/opta_history.py "$providers" "${fixtures[@]}" > "$dest/detail.json"
FOOTBALL_ROLE=rotation FOOTBALL_DETAIL="$dest/detail.json" FOOTBALL_SHEETS="$inputs/footy.json" \
  node ml/football-events.mjs "$inputs/football-box.json" "${fixtures[@]}" > "$dest/football.jsonl"
"$python" ml/expert_inputs.py "$dest/football.jsonl" --fixtures "${fixtures[@]}" --db "$inputs/11footy.db" > "$dest/features.jsonl"
"$python" ml/multitask.py "$dest/features.jsonl" > "$dest/neural.jsonl"
"$python" ml/stack_events.py --team-history --direct < "$dest/football.jsonl" > "$dest/linear.jsonl"
"$python" ml/expert_gate.py "$dest"/{football,linear,neural}.jsonl --audit "$dest/weights.json" > "$dest/base-Football.jsonl"
for sport in ATP WTA Football NBA; do
  echo "Estimating $sport components"
  base="$dest/base-$sport.jsonl"
  case "$sport" in
    ATP|WTA)
      history="$inputs/$sport.daily"
      "$python" ml/phase_inputs.py "$previous/mix-$sport.jsonl" "$providers" --daily "$history" > "$base"
      ;;
    NBA)
      history="$base"
      "$python" ml/phase_inputs.py "$previous/mix-NBA.jsonl" "$providers" \
        --boxes "$inputs/nba-box.json" --cache "${COURT_CACHE:-.court-cache}" > "$base"
      ;;
  esac
  "$python" ml/phase_model.py "$base" > "$dest/phase-$sport.jsonl"
  "$python" ml/phase_blend.py "$base" "$dest/phase-$sport.jsonl" > "$dest/blend-$sport.jsonl"
  if [[ $sport == Football ]]; then
    ln "$dest/blend-$sport.jsonl" "$dest/final-$sport.jsonl"
  else
    "$python" ml/short_history.py "$dest/blend-$sport.jsonl" "$providers" "$history" > "$dest/final-$sport.jsonl"
  fi
  "$python" ml/phase_calibration.py "$dest/final-$sport.jsonl" > "$dest/calibrated-$sport.jsonl"
  "$python" ml/phase_trees.py "$base" "$dest/final-$sport.jsonl" > "$dest/trees-$sport.jsonl"
  "$python" ml/event_agreement.py "$dest"/{final,calibrated,trees}"-$sport.jsonl" > "$dest/possible-$sport.txt"
done
for model in base blend final calibrated trees; do
  node --max-old-space-size=4608 ml/event-coverage.mjs "$dest/$model"-{ATP,WTA,Football,NBA}.jsonl > "$dest/$model.json"
  node ml/event-diagnostics.mjs "$dest/$model"-{ATP,WTA,Football,NBA}.jsonl > "$dest/$model-details.json"
done
