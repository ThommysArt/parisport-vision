import { readFileSync } from "node:fs";
import { goalEvents, playerEvents } from "../packages/model/events.ts";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const [boxes, ...files] = process.argv.slice(2);
if (!boxes || !files.length)
  throw Error("Supply player boxes and football event exports");
const { appearances, summaries } = read(boxes);
const history = new Map(),
  results = new Map();
const footy = process.env.FOOTBALL_SHEETS
  ? read(process.env.FOOTBALL_SHEETS)
  : [];
const hasDetail = !!process.env.FOOTBALL_DETAIL;
const detailed = process.env.FOOTBALL_DETAIL
  ? read(process.env.FOOTBALL_DETAIL)
  : [];
const key = (day, home, away) => JSON.stringify([day, home, away]);
for (const [source, games] of Object.entries({
  detailed,
  footy,
  summaries,
  appearances,
})) {
  for (const [day, home, away, h, a] of games) {
    const id = source + key(day, home, away);
    if (results.has(id)) throw Error("Duplicate player record " + id);
    results.set(id, { source, boxes: [h, a] });
    for (const [team, box] of [
      [home, h],
      [away, a],
    ]) {
      if (!history.has(team)) history.set(team, []);
      history
        .get(team)
        .push({ day, source, box, against: team === home ? a : h });
    }
  }
}
for (const games of history.values()) games.sort((a, b) => b.day - a.day);

// Select one attacking player per side from prior appearances only. Player
// IDs belong to one provider. Keep each history and its observation in one archive.
function forecast(team, day, rate, league) {
  const international = league === "INT";
  const prior =
    history
      .get(team)
      ?.filter(
        (g) => g.day < day && g.day >= day - (international ? 365 : 155),
      ) ?? [];
  if (!prior.length || (!rate && !hasDetail)) return;
  // Prefer complete event histories when two providers cover the same
  // day. Only the time of the *prior* match is used for this choice.
  // The detailed feed has limited coverage of qualifiers. Retain the
  // wider archive for those competitions when it covers the same date.
  const rotation = process.env.FOOTBALL_ROLE === "rotation";
  const preferred =
    international || league === "E1" || (league === "CLUB" && !rotation);
  let source = (
    (preferred &&
      prior.find((g) => g.day === prior[0].day && g.source === "footy")) ||
    prior[0]
  ).source;
  if (rotation && hasDetail) {
    // Use the historically reliable competition archive while it is fresh.
    const stable = preferred ? "footy" : "detailed";
    const delay = international ? 120 : league === "CLUB" ? 45 : 21;
    if (prior.some((g) => g.source === stable && day - g.day <= delay))
      source = stable;
  }
  const games = prior.filter((g) => g.source === source).slice(0, 12);
  const pool = new Map();
  for (const [i, game] of games.entries()) {
    for (const [id, goals, assists, minutes, shots, onTarget] of game.box) {
      if (!pool.has(id))
        pool.set(id, { id, n: 0, minutes: 0, impact: 0, counts: [0, 0, 0, 0] });
      const p = pool.get(id);
      p.n++;
      p.minutes += minutes ?? 75;
      p.impact +=
        0.9 ** i *
        (goals +
          0.65 * assists +
          0.12 * (shots ?? 0) +
          (0.4 * (minutes ?? 75)) / 90);
      [goals, assists, shots, onTarget].forEach(
        (value, k) => (p.counts[k] += value ?? 0),
      );
    }
  }
  if (hasDetail && (rotation || process.env.FOOTBALL_ROLE === "recent")) {
    // Discount older production if the attacker has fallen out of the rotation.
    for (const player of pool.values()) {
      const recent = games.slice(0, 4);
      const usage =
        recent.reduce((s, g) => {
          const row = g.box.find((x) => x[0] === player.id);
          return s + (row ? (row[3] ?? 75) / 90 : 0);
        }, 0) / recent.length;
      if (rotation) {
        const last = recent[0].box.find((x) => x[0] === player.id);
        const minutes = last ? (last[3] ?? 75) / 90 : 0;
        player.impact *= (0.25 + 0.6 * usage + 0.4 * minutes) ** 2;
      } else player.impact *= 0.3 + usage;
    }
  }
  const top = [...pool.values()].sort((a, b) => b.impact - a.impact)[0];
  if (!top) return;
  const [goals, assists, shots, onTarget] = top.counts;
  const appearances = games.flatMap((g) =>
    g.box.filter((p) => p[0] === top.id),
  );
  const perMatch = (k) =>
    appearances.reduce((n, p) => n + (p[k] ?? 0), 0) / top.n;
  const phases = hasDetail
    ? [
        Number(source === "detailed"),
        ...Array.from({ length: 14 }, (_, i) => perMatch(i + 6)),
        ...[1, 2, 4, 5].map(
          (k) =>
            appearances.filter((p) => p[k] > (k === 4 ? 1 : 0)).length / top.n,
        ),
        ...[3, 4, 5].map(
          (k) =>
            appearances.slice(0, 3).reduce((s, p) => s + (p[k] ?? 0), 0) /
            Math.min(top.n, 3),
        ),
        ...[4, 5, 7, 8, 9, 15, 16].flatMap((k) =>
          ["box", "against"].map(
            (side) =>
              games.reduce(
                (s, g) => s + g[side].reduce((n, p) => n + (p[k] ?? 0), 0),
                0,
              ) / games.length,
          ),
        ),
      ]
    : undefined;
  return {
    id: top.id,
    // At the start of a replay a fitted team rate may be unavailable.
    // Use observed goals in earlier player boxes with a league prior.
    rate:
      rate ??
      (games.reduce((s, g) => s + g.box.reduce((x, p) => x + p[1], 0), 0) +
        5 * 1.35) /
        (games.length + 5),
    phases,
    context: [
      games.length,
      top.n,
      top.minutes / top.n,
      ...top.counts.map((n) => (90 * n) / (top.minutes || 1)),
      ...[1, 4, 5].map(
        (k) =>
          games.reduce(
            (sum, game) =>
              sum + game.against.reduce((n, line) => n + (line[k] ?? 0), 0),
            0,
          ) / games.length,
      ),
    ],
    source,
    stats: {
      games: top.n,
      goals,
      assists,
      ...(source !== "appearances" ? { shots, onTarget } : {}),
    },
  };
}
for (const path of files) {
  for (const g of read(path)) {
    const { home, away, score, totals } = g,
      day = g.day ?? g.d;
    if (
      !home ||
      !away ||
      !Number.isInteger(day) ||
      (!totals && (g.p || g.combined))
    )
      throw Error("Rebuild with --events");
    const id = key(day, home, away);
    const events = [
      { key: "winner", p: g.combined ?? g.p, actual: g.outcome ?? g.y },
      ...goalEvents(totals, score),
    ];
    const context = [];
    const phases = [];
    for (const [side, team] of [home, away].entries()) {
      const player = forecast(
        team,
        day,
        side ? totals?.away : totals?.home,
        g.code,
      );
      if (hasDetail) phases.push(...(player?.phases ?? Array(36).fill(0)));
      context.push(...(player?.context ?? Array(10).fill(0)));
      const record = player && results.get(player.source + id);
      const box =
        player && record?.source === player.source
          ? record.boxes[side].find((x) => x[0] === player.id)
          : undefined;
      const props = playerEvents(player?.stats, player?.rate);
      props.forEach((prop, k) =>
        events.push({ ...prop, actual: box?.[[1, 2, 4, 5][k]] }),
      );
    }
    console.log(
      JSON.stringify({
        tour: "Football",
        id,
        day,
        events,
        league: g.code,
        context,
        ...(hasDetail ? { phases } : {}),
        stage: g.stage ?? "specialist",
      }),
    );
  }
}
