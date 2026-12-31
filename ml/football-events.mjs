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
const key = (day, home, away) => JSON.stringify([day, home, away]);
for (const [source, games] of Object.entries({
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
// IDs belong to one provider. Do not mix the two archives during a switch.
function forecast(team, day, rate, international) {
  const prior =
    history
      .get(team)
      ?.filter(
        (g) => g.day < day && g.day >= day - (international ? 365 : 155),
      ) ?? [];
  if (!prior.length || !rate) return;
  // Prefer complete event histories when two providers cover the same
  // day. Only the time of the *prior* match is used for this choice.
  const source = prior[0].source;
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
  const top = [...pool.values()].sort((a, b) => b.impact - a.impact)[0];
  if (!top) return;
  const [goals, assists, shots, onTarget] = top.counts;
  return {
    id: top.id,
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
    for (const [side, team] of [home, away].entries()) {
      const player = forecast(
        team,
        day,
        side ? totals?.away : totals?.home,
        g.code === "INT",
      );
      context.push(...(player?.context ?? Array(10).fill(0)));
      const record = player && results.get(player.source + id);
      const box =
        player && record?.source === player.source
          ? record.boxes[side].find((x) => x[0] === player.id)
          : undefined;
      const props = playerEvents(
        player?.stats,
        side ? totals?.away : totals?.home,
      );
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
        stage: g.stage ?? "specialist",
      }),
    );
  }
}
