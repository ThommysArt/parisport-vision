import { test } from "node:test";
import assert from "node:assert/strict";
import { forecast, markets, scorer } from "./index.ts";
import snapshot from "./snapshot.json" with { type: "json" };
const near = (x: number, y: number) =>
  assert.ok(Math.abs(x - y) < 1e-10, `${x} differs from ${y}`);
test("Every fixture has valid normalized markets", () => {
  const ids = new Set();
  for (const f of snapshot.fixtures) {
    const key = JSON.stringify(f);
    assert.ok(!ids.has(key));
    ids.add(key);
    const league = snapshot.leagues[f.league as keyof typeof snapshot.leagues];
    assert.ok(league.last < f.at.slice(0, 10));
    const m = forecast(league, f.home, f.away);
    near(
      m.result.reduce((a, b) => a + b),
      1,
    );
    near(m.result[0], m.margin[2]);
    near(m.result[2], 1 - m.margin[3]);
    near(m.both, (1 - Math.exp(-m.home)) * (1 - Math.exp(-m.away)));
    const sum = m.home + m.away;
    near(m.goals[2], 1 - Math.exp(-sum) * (1 + sum + (sum * sum) / 2));
    for (let i = 0; i < 2; i++) {
      assert.ok(
        m.early[i] >= m.lead[i] &&
          m.early[i] >= m.result[i * 2] &&
          m.early[i] <= 1,
      );
    }
    for (const p of [...m.margin, ...m.goals, ...m.result])
      assert.ok(p >= 0 && p <= 1);
  }
  assert.ok(ids.size > 0);
});
test("2UP agrees with an independent goal-by-goal recursion", () => {
  const u = 1.8,
    v = 1.1,
    m = markets(u, v);
  let active = new Map([[0, 1]]),
    weight = Math.exp(-u - v),
    hit = 0,
    win = 0;
  for (let n = 0; n < 45; n++) {
    const next = new Map<number, number>();
    for (const [lead, p] of active) {
      if (lead === 2) hit += weight * p;
      if (lead > 0) win += weight * p;
      for (const [delta, rate] of [
        [1, u],
        [-1, v],
      ]) {
        const l = lead === 2 ? 2 : lead + delta;
        next.set(l, (next.get(l) ?? 0) + (p * rate) / (u + v));
      }
    }
    active = next;
    weight *= (u + v) / (n + 1);
  }
  near(hit, m.lead[0]);
  near(win, m.early[0]);
  near(win, markets(v, u).early[1]);
});
test("Scorer probabilities increase with team goal rate", () => {
  const player = snapshot.players["Real Madrid"].find((p) =>
    p.name.includes("Mbappé"),
  )!;
  assert.ok(scorer(player, 2) > scorer(player, 1));
  assert.ok(scorer(player, 2) < 1 - Math.exp(-2));
});
test("Invalid rates and self matches fail", () => {
  assert.throws(() => markets(NaN, 1));
  assert.throws(() => forecast(snapshot.leagues.E0, "Arsenal", "Arsenal"));
});
