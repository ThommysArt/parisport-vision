import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import {
  confidence,
  eventReport,
  eventCoverage,
} from "../packages/model/events.ts";
const seen = new Set(),
  tests = [],
  best = [],
  sets = [];
const twoSides = (...keys) => [...keys, ...keys];
const tennis = [
  "winner",
  "deciding set",
  "tie-break",
  "total games",
  "total points",
  ...twoSides(
    "player games",
    "player aces",
    "player double faults",
    "player breaks",
  ),
];
const expected = {
  Football: [
    "winner",
    ...[0, 1, 2, 3, 4].map((n) => "Goals " + (n + 0.5)),
    "Both teams score",
    ...twoSides(
      "player goals",
      "player assists",
      "player shots",
      "player shots on target",
    ),
  ],
  NBA: [
    "winner",
    "total points",
    ...twoSides(
      "team points",
      "team assists",
      "team threes",
      "player points",
      "player assists",
      "player rebounds",
      "player threes",
    ),
  ],
  ATP: tennis,
  WTA: tennis,
};
const completeGames = {};
const reasons = {};
for (const file of process.argv.slice(2)) {
  for await (const line of createInterface({ input: createReadStream(file) })) {
    const g = JSON.parse(line);
    const id = g.tour + ":" + g.id;
    if (
      !g.tour ||
      !g.id ||
      seen.has(id) ||
      !Number.isInteger(g.day) ||
      !g.events?.length ||
      g.events.length !== expected[g.tour]?.length ||
      g.events.some((e, i) => e.key !== expected[g.tour][i])
    )
      throw Error("Missing or duplicate fixture or question " + id);
    seen.add(id);
    const totals = (completeGames[g.tour] ??= {
      fixtures: 0,
      settled: 0,
      allCorrect: 0,
    });
    const game = eventReport(g.events);
    totals.fixtures++;
    if (game.settled === game.tests) totals.settled++;
    if (game.hits === game.tests) totals.allCorrect++;
    if (g.sets) sets.push({ ...g.sets, tour: g.tour });
    const date = new Date(g.day * 86400000);
    const season =
      date.getUTCFullYear() -
      Number(
        g.tour === "NBA"
          ? date.getUTCMonth() < 9
          : g.tour === "Football" &&
              g.league !== "INT" &&
              date.getUTCMonth() < 6,
      );
    const league = g.league ?? g.tour;
    if (g.reason) {
      const why = g.tour + " " + g.reason;
      reasons[why] = (reasons[why] ?? 0) + 1;
    }
    for (const e of g.events) {
      e.tour = g.tour;
      e.league = league;
      e.season = season;
      e.history = g.history;
      e.stage = g.stage;
      tests.push(e);
    }
    best.push(
      g.events.reduce((a, b) => (confidence(b) > confidence(a) ? b : a)),
    );
  }
}
if (!tests.length) throw Error("Supply one JSONL replay per input");
// A rare event may never clear 50%. Measure whether the model still
// ranks its occurrences ahead of non-occurrences, giving ties half credit.
function typeReport(rows) {
  const report = eventReport(rows);
  const binary = report.binary;
  if (!binary?.positives || !binary.negatives) return report;
  const ranked = rows
    .filter((e) => e.actual != null && e.p != null)
    .sort((a, b) => a.p - b.p);
  let pairs = 0,
    lower = 0;
  for (let i = 0; i < ranked.length;) {
    let j = i,
      positives = 0;
    while (j < ranked.length && ranked[j].p === ranked[i].p) {
      const e = ranked[j++];
      if (e.actual > (e.line ?? 0)) positives++;
    }
    const negatives = j - i - positives;
    pairs += positives * (lower + negatives / 2);
    lower += negatives;
    i = j;
  }
  binary.auc = pairs / (binary.positives * binary.negatives);
  return report;
}
const group = (entries, fn, report = eventReport) =>
  Object.fromEntries(
    Object.entries(Object.groupBy(entries, fn)).map(([key, rows]) => [
      key,
      report(rows),
    ]),
  );
const types = group(tests, (e) => e.tour + " " + e.key, typeReport);
const fallbacks = group(
  tests.filter((e) => e.fallback),
  (e) => e.tour + " " + e.key,
);
const pooled = eventReport(tests);
const winners = tests.filter((e) => e.key === "winner");
console.log(
  JSON.stringify(
    {
      fixtures: seen.size,
      completeGames,
      coverage: eventCoverage,
      pooled,
      types,
      fallbacks,
      reasons,
      exactSets: group(sets, (e) => e.tour),
      bySport: group(tests, (e) => e.tour),
      byLeague: group(tests, (e) => e.league),
      leagueWinners: group(winners, (e) => e.league),
      bySeason: group(tests, (e) => e.league + " " + e.season),
      football: group(
        tests.filter((e) => e.stage),
        (e) => e.stage + " " + e.key,
      ),
      tennisExperience: group(
        tests.filter((e) => e.history != null),
        (e) =>
          e.tour +
          " " +
          (e.history === 0
            ? "debut"
            : e.history < 3
              ? "one or two"
              : "experienced"),
      ),
      players: eventReport(tests.filter((e) => e.key.startsWith("player "))),
      winners: eventReport(winners),
      bestPerGame: eventReport(best),
      reached: pooled.reached && Object.values(types).every((t) => t.reached),
    },
    null,
    2,
  ),
);
