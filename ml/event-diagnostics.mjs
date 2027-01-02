// Settlement-only diagnostics. Reads saved forecasts and never emits a pick.
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { confidence, eventReport } from "../packages/model/events.ts";
const winners = [],
  recent = [],
  late = [],
  seen = new Set(),
  byTour = new Map();
const failures = process.argv.includes("--failures");
const files = process.argv.slice(2).filter((x) => x !== "--failures");
// Conditioning on settled events is descriptive only. Keep the result out
// of the band and require every side of every question on the fixture.
const winnerByEventAccuracy = {};
function recordBand(tour, events) {
  if (events.length < 2 || events.some((e) => e.p == null || e.actual == null))
    return;
  const [winner, ...others] = events;
  const { hits, tests } = eventReport(others);
  const band =
    hits === tests
      ? "perfect"
      : 5 * hits >= 4 * tests
        ? "80 to under 100"
        : 5 * hits >= 3 * tests
          ? "60 to under 80"
          : "under 60";
  const correct = eventReport([winner]).hits;
  for (const key of ["all", tour]) {
    const groups = (winnerByEventAccuracy[key] ??= {});
    const row = (groups[band] ??= { fixtures: 0, winnersCorrect: 0 });
    row.fixtures++;
    row.winnersCorrect += correct;
  }
}
for (const file of files) {
  for await (const line of createInterface({ input: createReadStream(file) })) {
    const g = JSON.parse(line);
    const id = g.tour + ":" + g.id;
    if (
      !g.id ||
      seen.has(id) ||
      !Number.isInteger(g.day) ||
      g.events[0]?.key !== "winner"
    )
      throw Error("Invalid or duplicate fixture " + id);
    seen.add(id);
    const winner = g.events[0];
    if (failures) {
      const misses = [];
      for (const [index, e] of g.events.entries()) {
        if (e.p == null || e.actual == null || eventReport([e]).hits) continue;
        misses.push({
          index,
          key: e.key,
          confidence: confidence(e),
          p: e.p,
          line: e.line,
          actual: e.actual,
          error: e.mean == null ? undefined : e.mean - e.actual,
        });
      }
      if (misses.length)
        console.log(
          JSON.stringify({
            id,
            day: g.day,
            misses: misses.sort((a, b) => b.confidence - a.confidence),
          }),
        );
      continue;
    }
    recordBand(g.tour, g.events);
    winners.push(winner);
    if (!byTour.has(g.tour)) byTour.set(g.tour, []);
    byTour.get(g.tour).push(winner);
    if (g.day * 86400000 >= Date.UTC(2026, 0, 1)) {
      recent.push(...g.events);
      late.push(winner);
    }
  }
}
if (!seen.size) throw Error("Supply one or more JSONL replays");
if (!failures) {
  const group = Object.fromEntries(
    [...byTour].map(([tour, events]) => [tour, eventReport(events)]),
  );
  console.log(
    JSON.stringify(
      {
        winners: eventReport(winners),
        byTour: group,
        winnerByEventAccuracy,
        from2026: eventReport(recent),
        winnersFrom2026: eventReport(late),
      },
      null,
      2,
    ),
  );
}
