#!/usr/bin/env bash
# Refit on earlier calendar years, then evaluate all scheduled questions.
# Pass the event-accuracy replay directory and a fresh private output path.
set -euo pipefail
umask 077
inputs=${1:?Supply the event replay directory}
dest=${2:?Supply a new output directory}
python=${PYTHON:-python}
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
mkdir "$dest"
fixtures=("$inputs"/{prior,dom,nat,club}.json)
pairs=()
for sport in ATP WTA Football NBA; do
  source="$inputs/$sport.jsonl"
  case "$sport" in
    ATP|WTA)
      context=(--daily "$inputs/$sport.daily")
      linear=(--tennis-history "$inputs/$sport.daily")
      ;;
    Football)
      context=(--fixtures "${fixtures[@]}")
      if [[ -f "$inputs/11footy.db" ]]; then context+=(--db "$inputs/11footy.db"); fi
      linear=(--team-history)
      ;;
    NBA)
      context=(--schedule "${COURT_CACHE:-.court-cache}/nba-replay.json" --boxes "$inputs/nba-box.json")
      linear=(--team-history)
      ;;
  esac
  echo "Training $sport"
  "$python" ml/expert_inputs.py "$source" "${context[@]}" > "$dest/input-$sport.jsonl"
  "$python" ml/stack_events.py --direct "${linear[@]}" < "$source" > "$dest/linear-$sport.jsonl"
  "$python" ml/multitask.py "$dest/input-$sport.jsonl" --winner-only > "$dest/control-$sport.jsonl"
  "$python" ml/multitask.py "$dest/input-$sport.jsonl" > "$dest/neural-$sport.jsonl"
  pairs+=(--pair "$dest/control-$sport.jsonl" "$dest/neural-$sport.jsonl")
  experts=("$source" "$dest/linear-$sport.jsonl" "$dest/neural-$sport.jsonl")
  "$python" ml/expert_gate.py "${experts[@]}" --audit "$dest/weights-$sport.json" > "$dest/mix-$sport.jsonl"
  "$python" ml/joint_outcomes.py "$dest/mix-$sport.jsonl" > "$dest/joint-$sport.jsonl"
  "$python" ml/event_agreement.py "${experts[@]}" "$dest/mix-$sport.jsonl" "$dest/joint-$sport.jsonl" > "$dest/possible-$sport.txt"
  node ml/event-diagnostics.mjs --failures "$dest/mix-$sport.jsonl" > "$dest/failures-$sport.jsonl"
  # Optional sensitivity analysis. Tennis already simulates individual points.
  if [[ ${PATH_EXPERT:-0} == 1 && ( $sport == NBA || $sport == Football ) ]]; then
    node ml/scenarios.mjs < "$dest/input-$sport.jsonl" > "$dest/paths-$sport.jsonl"
    "$python" ml/expert_gate.py "${experts[@]}" "$dest/paths-$sport.jsonl" \
      --audit "$dest/path-weights-$sport.json" > "$dest/extra-$sport.jsonl"
  fi
done
"$python" ml/paired_winners.py "${pairs[@]}" > "$dest/paired-winners.txt"
for run in control neural mix joint; do
  node ml/event-diagnostics.mjs "$dest/$run"-{ATP,WTA,Football,NBA}.jsonl > "$dest/$run-details.json"
  node --max-old-space-size=4608 ml/event-coverage.mjs "$dest/$run"-{ATP,WTA,Football,NBA}.jsonl > "$dest/$run.json"
done
if [[ ${PATH_EXPERT:-0} == 1 ]]; then
  node --max-old-space-size=4608 ml/event-coverage.mjs "$dest"/mix-{ATP,WTA}.jsonl "$dest"/extra-{Football,NBA}.jsonl > "$dest/extra.json"
fi
