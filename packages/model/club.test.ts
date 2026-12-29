import { test } from "node:test";
import assert from "node:assert/strict";
import { clubForecast, trainClub, clubStyle } from "./club.ts";
import { markets } from "./index.ts";
import { fit, epoch, DAY, type Row } from "./fit.ts";
import { attach, specialist } from "./specialists.ts";
import { nationalMargin } from "./national.ts";
import { adjusted } from "./context.ts";

const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-10);
const tree = { home: 1.8, away: 1.3 };
const base = { home: 1.2, away: 1.5 };
test("Club strength reallocates goals, keeps over 2.5 stable and applies context once", () => {
  const f = clubForecast(tree, base, [0, 0], true, -1.7);
  assert.ok(f.away > f.home);
  near(f.home + f.away, 3.1);
  near(f.goals[2], markets(1.8, 1.3).goals[2]);
  const reverse = clubForecast(
    { home: 1.3, away: 1.8 },
    { home: 1.5, away: 1.2 },
    [0, 0],
    true,
    1.7,
  );
  for (let i = 0; i < 3; i++) near(reverse.result[i], f.result[2 - i]);
  const shift = clubForecast(tree, base, [0.1, -0.05], true, -1.7);
  near(shift.home, f.home * Math.exp(0.1));
  near(shift.away, f.away * Math.exp(-0.05));
  assert.deepEqual(clubForecast(tree, base, [0, 0], false), markets(1.8, 1.3));
});
const at = "2026-01-01",
  cut = epoch(at);
const game = { home: "A", away: "B", neutral: true, league: "CLUB", at };
const row = (day: number, x: number, y: number): Row => [
  cut + day,
  "A",
  "B",
  x,
  y,
  -1,
  -1,
  -1,
  -1,
  1,
];
const rows = [row(-10, 1, 1), row(-7, 1, 1)];
test("Cross-competition strength ignores national games, future results and unknown teams", () => {
  const model = fit(rows, cut, "CLUB");
  function graph(pools?: Record<string, Row[]>) {
    attach(model, rows, cut, pools);
    return specialist(model, game, cut)?.league.club;
  }
  assert.equal(graph(), undefined);
  assert.equal(
    graph({ INT: [row(-2, 10, 0)], E0: [row(0, 20, 0)] }),
    undefined,
  );
  const local = [row(-1, 0, 4)];
  const full = graph({
    E0: [...local, row(0, 9, 0)],
    INT: [row(-2, 10, 0)],
    CLUB: rows,
  });
  assert.ok(nationalMargin(game, full)! < 0);
  assert.deepEqual(full, graph({ E0: local }));
  assert.equal(nationalMargin({ ...game, away: "Unseen" }, full), undefined);
  const f = adjusted(
    model,
    game,
    { games: [], squads: {}, profiles: {}, newsDate: at },
    {},
    [],
    cut * DAY,
    {
      cutoff: cut,
      count: 2,
      bias: 0,
      trees: [{ feature: 2, threshold: 0, low: 0, high: 0.1 }],
    },
  );
  assert.equal(f.clubMargin, nationalMargin(game, full));
});
test("Incomplete squad coverage is visible before a confirmed team sheet", () => {
  const model = fit(rows, cut, "E0");
  const check = (lineups?: string[][]) =>
    adjusted(
      model,
      { ...game, league: "E0", lineups },
      {
        games: [],
        squads: {},
        profiles: {},
        newsDate: at,
        incompleteSquads: ["E0"],
      },
      {},
      [],
      cut * DAY,
    ).warnings.some((w) => w.title === "Partial squad coverage");
  assert.ok(check());
  assert.equal(check([[], []]), false);
});

test("Coverage and pace estimates use the same cutoff as the club network", () => {
  const prior = [...rows, [cut - 20, "A", "C", 4, 2, -1, -1, -1, -1, 0] as Row];
  const model = trainClub(prior, cut);
  assert.deepEqual(
    trainClub([...prior, row(0, 5, 0), row(10, 4, 0), row(-5000, 3, 1)], cut),
    model,
  );
  assert.equal(clubStyle({ ...game, away: "Unseen" }, model), undefined);
  const a = clubStyle(game, model)!;
  const b = clubStyle({ home: "B", away: "A" }, model)!;
  assert.ok(a.exposure > 0);
  near(a.exposure, -b.exposure);
  near(a.pace, b.pace);
  const symmetric = { home: 1.2, away: 1.2 };
  const f = clubForecast(symmetric, symmetric, [0, 0], true, 0, a);
  const r = clubForecast(symmetric, symmetric, [0, 0], true, 0, b);
  assert.ok(f.home > f.away);
  near(f.home, r.away);
  near(f.away, r.home);
  const open = clubForecast(symmetric, symmetric, [0, 0], true, 0, {
    ...a,
    pace: a.pace + 1,
  });
  assert.ok(open.goals[2] > f.goals[2]);
  const shifted = clubForecast(symmetric, symmetric, [0.09, -0.03], true, 0, a);
  near(shifted.home, f.home * Math.exp(0.09));
  near(shifted.away, f.away * Math.exp(-0.03));
});
