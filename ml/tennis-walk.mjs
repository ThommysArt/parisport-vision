// Feed daily pre-match snapshots from tennis_history.py into the app simulator.
import { createInterface } from "node:readline";
import { analyze } from "../packages/model/courtModel.ts";
import { setCount, tennisEvents } from "./tennis-events.mjs";

const tour = process.argv[2];
if (!["ATP", "WTA"].includes(tour)) throw Error("Expected ATP or WTA");
const recent = new Map();
let previous = 0;
for await (const line of createInterface({ input: process.stdin })) {
  const { day, games, profiles, serve } = JSON.parse(line);
  const at = Date.UTC(
    +day.slice(0, 4),
    +day.slice(4, 6) - 1,
    +day.slice(6),
    12,
  );
  if (!(at > previous)) throw Error("Expected strictly increasing snapshots");
  previous = at;
  const snapshot = {
    before: at - 1,
    profiles: new Map(Object.entries(profiles)),
    serve,
  };
  const completed = [];
  for (const [index, row] of games.entries()) {
    const names = [row.winner_name, row.loser_name].sort();
    const winner = names.indexOf(row.winner_name);
    const id = [tour, day, row.tourney_id, row.match_num, index].join("-");
    const bestOf = +row.best_of;
    const game = {
      id,
      at: new Date(at).toISOString(),
      tour,
      timed: true,
      state: "scheduled",
      title: row.tourney_name + (row.round === "F" ? " Final" : ""),
      bestOf,
      sides: names.map((name, i) => ({
        name,
        id: name,
        periods: [],
        rank: +(i === winner ? row.winner_rank : row.loser_rank) || undefined,
      })),
    };
    const feed = [
      ...new Set(names.flatMap((name) => recent.get(name) ?? [])),
    ].filter((m) => Date.parse(m.at) >= at - 7 * 86400000);
    const a = analyze(
      game,
      feed,
      at - 1,
      ["", "Hard", "Clay", "Grass"].indexOf(row.surface),
      undefined,
      1200,
      snapshot,
    );
    const sets = row.score
      .trim()
      .replace(/\(\d+\)/g, "")
      .split(/\s+/)
      .map((s) => s.split("-").map(Number));
    const valid =
      [3, 5].includes(bestOf) &&
      sets.length <= bestOf &&
      sets.every(
        (pair) =>
          pair.length === 2 &&
          pair.every(Number.isInteger) &&
          Math.max(...pair) >= 6,
      ) &&
      sets.filter(([x, y]) => x > y).length === (bestOf + 1) / 2 &&
      sets.at(-1)[0] > sets.at(-1)[1];
    const events = tennisEvents(
      a,
      names,
      valid ? { sets, stats: row.stats } : undefined,
      bestOf,
      winner,
    );
    if (!valid) delete events[0].actual;
    const history = Math.min(
      ...names.map((name) => profiles[name]?.bio[4] ?? 0),
    );
    console.log(
      JSON.stringify({
        tour,
        id,
        day: Math.floor(at / 86400000),
        history,
        events,
        sets: setCount(a, bestOf, valid ? sets : undefined),
        reason: !valid
          ? "Incomplete or non-standard score"
          : !a.lines.length
            ? "No simulated lines"
            : undefined,
      }),
    );
    if (valid)
      completed.push({
        ...game,
        state: "final",
        status: "Final",
        sides: game.sides.map((s, i) => ({
          ...s,
          winner: i === winner,
          periods: sets.map((pair) => pair[i === winner ? 0 : 1]),
        })),
      });
  }
  for (const game of completed)
    for (const { name } of game.sides) {
      recent.set(name, [game, ...(recent.get(name) ?? []).slice(0, 14)]);
    }
}
