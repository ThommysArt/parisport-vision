// Replay the same fixture list for the old and current club policies. No
// lineup, injury, price or weather data from after the start of the month.
import { readFileSync } from "node:fs";
import frozen from "./trees-replay.json" with { type: "json" };
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";
import { attach } from "../packages/model/specialists.ts";
import { clubForecast, clubStyle } from "../packages/model/club.ts";
import { adjusted } from "../packages/model/context.ts";

const pools = JSON.parse(snapshot.training);
const rows = JSON.parse(snapshot.world).CLUB;
const end = epoch(snapshot.asOf);
const first = epoch("2025-08-01");
if (frozen.cutoff > first) throw Error("Replay forest trained after start");
// The optional file contains only verified winner labels, never scores.
// It must stay out of fitting and totals evaluation.
const fixtures = rows.map(([day, home, away, x, y, , , , , neutral]) => ({
  day,
  home,
  away,
  x,
  y,
  neutral,
  outcome: 1 - Math.sign(x - y),
}));
if (process.argv.includes("--regulation")) {
  if (!process.argv.includes("--predictions"))
    throw Error("Regulation labels require --predictions");
  const extra = JSON.parse(readFileSync(0, "utf8"));
  const key = ({ day, home, away }) => JSON.stringify([day, home, away]);
  const seen = new Set(fixtures.map(key));
  for (const row of extra) {
    const { day, home, away, neutral, outcome } = row;
    if (
      !Number.isInteger(day) ||
      day < first ||
      day >= end ||
      !home ||
      !away ||
      home === away ||
      typeof neutral !== "boolean" ||
      ![0, 1, 2].includes(outcome) ||
      seen.has(key(row))
    )
      throw Error("Invalid or duplicate regulation label");
    seen.add(key(row));
    fixtures.push({ day, home, away, neutral, outcome });
  }
  fixtures.sort((a, b) => a.day - b.day);
}
const results = {};
const predictions = [];
function add(group, forecast, x, y) {
  const part = (results[group] ??= {
    n: 0,
    hits: 0,
    loss: 0,
    brier: 0,
    over25: 0,
    drawsMissed: 0,
    high: 0,
    highHits: 0,
  });
  const p = forecast.result;
  const actual = x > y ? 0 : x === y ? 1 : 2;
  const correct = p.indexOf(Math.max(...p)) === actual;
  part.n++;
  part.hits += Number(correct);
  part.loss -= Math.log(Math.max(1e-12, p[actual]));
  part.brier += p.reduce((s, v, i) => s + (v - Number(i === actual)) ** 2, 0);
  part.over25 += (forecast.goals[2] - Number(x + y > 2)) ** 2;
  part.drawsMissed += Number(x === y && !correct);
  if (Math.max(...p) >= 0.95) {
    part.high++;
    part.highHits += Number(correct);
  }
  return correct;
}
for (let start = first; start < end;) {
  const date = new Date(start * DAY);
  const stop = Math.min(end, date.setUTCMonth(date.getUTCMonth() + 1) / DAY);
  const history = rows.filter(([d]) => d < start);
  const model = fit(history, start, "CLUB");
  attach(model, history, start, pools);
  const context = {
    games: [],
    squads: {},
    profiles: {},
    newsDate: new Date(start * DAY).toISOString(),
  };
  for (const { day: d, home, away, x, y, neutral, outcome } of fixtures) {
    if (d < start || d >= stop) continue;
    model.teams[home] ??= [0, 0];
    model.teams[away] ??= [0, 0];
    const game = {
      home,
      away,
      league: "CLUB",
      at: new Date(d * DAY).toISOString(),
      neutral: !!neutral,
    };
    const f = adjusted(model, game, context, {}, [], start * DAY, frozen);
    if (x === undefined) {
      predictions.push({
        day: d,
        home,
        away,
        neutral: !!neutral,
        p: f.m.result,
      ...(process.argv.includes("--events") ? { code:"CLUB", score: x === undefined ? undefined : [x, y], totals: { home: f.m.home, away: f.m.away, goals: f.m.goals, both: f.m.both } } : {}),
        y: outcome,
        group: "Extended knockout",
      });
      continue;
    }
    const [a, b] = f.sides.map((s, i) => s.attack + f.sides[1 - i].defence);
    const prior = f.trees
      ? markets(f.trees.home * Math.exp(a), f.trees.away * Math.exp(b))
      : f.candidate;
    const was = add("previous", prior, x, y);
    const now = add("current", f.m, x, y);
    let group = "No prior rating";
    const network = f.trees
      ? clubForecast(f.trees, f.base, [a, b], game.neutral, f.clubMargin)
      : f.candidate;
    add("networkOnly", network, x, y);
    if (f.clubMargin === undefined) add("fallback", f.m, x, y);
    else {
      add("covered", f.m, x, y);
      const opposite = (f.trees.home - f.trees.away) * f.clubMargin < 0;
      const style = clubStyle(game, f.expert?.league.club);
      group = opposite
        ? "Opposing ratings"
        : Math.abs(style.exposure) > Math.log(3)
          ? "Uneven exposure"
          : Math.abs(style.pace) > 0.5
            ? "Unusual pace"
            : "Other rated clubs";
      if (opposite) {
        add("opposedPrevious", prior, x, y);
        add("opposed", f.m, x, y);
      }
    }
    predictions.push({
      day: d,
      home,
      away,
      neutral: !!neutral,
      p: f.m.result,
      ...(process.argv.includes("--events") ? { code:"CLUB", score: x === undefined ? undefined : [x, y], totals: { home: f.m.home, away: f.m.away, goals: f.m.goals, both: f.m.both } } : {}),
      y: outcome,
      group,
    });
    if (was !== now) add(now ? "fixed" : "lost", f.m, x, y);
  }
  start = stop;
}
for (const v of Object.values(results)) {
  for (const key of ["loss", "brier", "over25"]) v[key] /= v.n;
}
if (process.argv.includes("--predictions"))
  console.log(JSON.stringify(predictions));
else console.log(JSON.stringify(results, null, 2));
