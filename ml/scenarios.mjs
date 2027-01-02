// Map complete paths onto the fixed event schema. No settlement fields
// are available to the simulation. Unissued questions stay unissued.
import { createInterface } from "node:readline";
import {
  footballPath,
  basketballPath,
  scenarioRandom,
} from "../packages/model/paths.ts";
const trials = 384;
for await (const line of createInterface({ input: process.stdin })) {
  const g = JSON.parse(line);
  const football = g.tour === "Football";
  if (!football && g.tour !== "NBA") throw Error("Expected NBA or Football");
  const ev = g.events;
  const random = scenarioRandom(g.id);
  if (ev[0].p && (football || ev[1].p != null)) {
    const plans = [0, 1].map((i) => {
      if (football) {
        const shape = g.experts["shape" + i],
          opp = g.experts["shape" + (1 - i)];
        const j = 7 + i * 4;
        const shots = Math.min(24, Math.max(6, (shape[5] + opp[9] + 12) / 3));
        const rate = g.rates[i];
        const expected = (shape[8] + opp[11]) / 2;
        const goals = rate + 0.14 * (expected - 1.35);
        const share = ev[j + 2].mean ?? 2;
        return {
          goals: Math.max(0.1, goals),
          shots,
          red: Math.min(0.25, (shape[7] + 0.05) / 2),
          possession: shape[4],
          accuracy: Math.min(
            0.6,
            Math.max(0.22, (shape[6] + opp[10] + 4) / (shape[5] + opp[9] + 12)),
          ),
          player: {
            minutes: g.context[i * 10 + 2] || 75,
            goals: ev[j].mean ?? 0.2,
            assists: ev[j + 1].mean ?? 0.12,
            shots: share,
            target: ev[j + 3].mean ?? 0.35 * share,
          },
        };
      }
      const j = 2 + 7 * i;
      return {
        points: ev[j].mean,
        assists: ev[j + 1].mean,
        threes: ev[j + 2].mean,
        rest: g.context[i * 12 + 1],
        player: {
          minutes: g.context[i * 12 + 3] || 32,
          points: ev[j + 3].mean ?? 16,
          assists: ev[j + 4].mean ?? 4,
          rebounds: ev[j + 5].mean ?? 5,
          threes: ev[j + 6].mean ?? 2,
        },
      };
    });
    const sums = ev.map(() => 0),
      over = ev.map(() => 0),
      wins = ev[0].p.map(() => 0);
    for (let t = 0; t < trials; t++) {
      let counts;
      if (football) {
        const [a, b] = footballPath(plans, random),
          total = a.goals + b.goals;
        wins[1 - Math.sign(a.goals - b.goals)]++;
        counts = [
          0,
          total,
          total,
          total,
          total,
          total,
          Number(a.goals > 0 && b.goals > 0),
          ...a.player,
          ...b.player,
        ];
      } else {
        const [a, b] = basketballPath(plans, random);
        wins[Number(b.points > a.points)]++;
        counts = [
          0,
          a.points + b.points,
          a.points,
          a.assists,
          a.threes,
          ...a.player,
          b.points,
          b.assists,
          b.threes,
          ...b.player,
        ];
      }
      for (let j = 1; j < ev.length; j++) {
        sums[j] += counts[j];
        over[j] += Number(counts[j] > (ev[j].line ?? 0));
      }
    }
    ev[0].p = wins.map((v) => v / trials);
    for (let j = 1; j < ev.length; j++) {
      if (ev[j].p == null) continue;
      ev[j].p = over[j] / trials;
      if (ev[j].mean != null) ev[j].mean = sums[j] / trials;
    }
  }
  delete g.context;
  delete g.rates;
  delete g.experts;
  console.log(JSON.stringify(g));
}
