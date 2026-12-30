// Feed ml/domestic-replay.mjs --predictions through stdin. No data downloads.
import { readFileSync } from "node:fs";
import { leadPaths } from "../packages/model/leadPaths.ts";
const games = JSON.parse(readFileSync(0, "utf8"));
let ms = 0;
const result = {},
  leads = {};
function score(name, probabilities, outcome) {
  const m = (result[name] ??= { games: 0, hits: 0, loss: 0, brier: 0 });
  m.games++;
  m.hits += Number(
    probabilities.indexOf(Math.max(...probabilities)) === outcome,
  );
  m.loss -= Math.log(Math.max(1e-12, probabilities[outcome]));
  m.brier += probabilities.reduce(
    (s, p, i) => s + (p - Number(i === outcome)) ** 2,
    0,
  );
}
function risk(name, p, drop) {
  const m = (leads[name] ??= { games: 0, expected: 0, observed: 0, brier: 0 });
  m.games++;
  m.observed += Number(drop);
  m.expected += p;
  m.brier += (Number(drop) - p) ** 2;
}
for (const g of games) {
  const [home, away] = g.rates;
  const start = performance.now();
  const forecast = leadPaths({ home, away });
  ms += performance.now() - start;
  const simple = leadPaths({ home, away }, false);
  score("team", g.probabilities, g.outcome);
  score("paths", forecast.result, g.outcome);
  if (g.pick === 1 || Math.min(...g.halftime) < 0) continue;
  const ahead = g.halftime[g.pick / 2] > g.halftime[1 - g.pick / 2];
  const failed = g.pick !== g.outcome;
  for (const [name, f] of Object.entries({ simple, calibrated: forecast })) {
    const { lead, drop, ifAhead } = f.sides[g.pick / 2];
    risk(name + "Lead", lead, ahead);
    risk(name + "Drop", drop, ahead && failed);
    if (!ahead) continue;
    risk(name + "GivenLead", ifAhead, failed);
    risk(name + "Draw", f.joint[g.pick][1] / lead, g.outcome === 1);
    risk(
      name + "Loss",
      f.joint[g.pick][2 - g.pick] / lead,
      g.outcome === 2 - g.pick,
    );
    if (name === "calibrated")
      risk(
        ifAhead < 0.1
          ? "below10"
          : ifAhead < 0.2
            ? "10to20"
            : ifAhead < 0.25
              ? "20to25"
              : "atLeast25",
        ifAhead,
        failed,
      );
  }
}
for (const m of Object.values(result)) {
  m.loss /= m.games;
  m.brier /= m.games;
}
for (const m of Object.values(leads)) m.brier /= m.games;
console.table(result);
console.table(leads);
console.log("Mean milliseconds per calibrated forecast", ms / games.length);
