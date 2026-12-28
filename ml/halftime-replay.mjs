// Pipe ml/domestic-replay.mjs --predictions here. To compare the frozen
// pre-match headline too, pipe through ml/result-errors.mjs --halftime.
// Observed halftime scores must never enter a pre-match replay.
import { readFileSync } from "node:fs";
import { halftimeForecast } from "../packages/model/halftime.ts";
import { confidenceReport } from "../packages/model/confidence.ts";

const games = JSON.parse(readFileSync(0, "utf8"));
const fit = process.argv.includes("--fit-prices");
const paired = games.some((g) => g.combined);
if ((paired || fit) && !games.every((g) => g.combined))
  throw Error("Pipe the full schedule through result-errors.mjs --halftime");
if (fit && games.some((g) => g.d >= Date.UTC(2024, 7, 1) / 86400000))
  throw Error("Expected development predictions through July 2024");
const samples = {},
  training = [];
let fixed = 0,
  lost = 0;
const pick = (p) => p.indexOf(Math.max(...p));
function add(group, probabilities, outcome) {
  (samples[group] ??= []).push({ probabilities, outcome });
}
for (const g of games) {
  const {
    rates: [home, away],
    halftime,
    outcome,
    probabilities: team,
    combined,
  } = g;
  const [h, a] = halftime;
  if (h < 0 || a < 0) continue;
  const { raw, result } = halftimeForecast({ home, away }, halftime);
  if (fit) {
    if (g.d < Date.UTC(2024, 0, 1) / 86400000)
      training.push([g.d, ...result, ...team, ...combined, outcome]);
    continue;
  }
  const state =
    h === a
      ? "level"
      : g.pick === 1
        ? "drawPick"
        : Math.sign(h - a) === 1 - g.pick
          ? "favoriteAhead"
          : "favoriteBehind";
  add("raw", raw, outcome);
  add("calibrated", result, outcome);
  add(state, result, outcome);
  if (paired) {
    const p = halftimeForecast({ home, away }, halftime, {
      team,
      combined,
    }).result;
    add("headline", p, outcome);
    add("headline-" + state, p, outcome);
    fixed += Number(pick(result) !== outcome && pick(p) === outcome);
    lost += Number(pick(result) === outcome && pick(p) !== outcome);
  }
}
if (fit) console.log(JSON.stringify(training));
else if (paired) console.log({ fixed, lost });
for (const [group, rows] of Object.entries(samples)) {
  const [all, , , , , high] = confidenceReport(rows);
  const loss =
    rows.reduce(
      (s, r) => s - Math.log(Math.max(1e-12, r.probabilities[r.outcome])),
      0,
    ) / rows.length;
  const brier =
    rows.reduce(
      (s, r) =>
        s +
        r.probabilities.reduce(
          (ss, p, i) => ss + (p - Number(i === r.outcome)) ** 2,
          0,
        ),
      0,
    ) / rows.length;
  console.log(group, {
    n: all.n,
    hits: Math.round(all.accuracy * all.n),
    accuracy: all.accuracy,
    loss,
    brier,
    high,
  });
}
