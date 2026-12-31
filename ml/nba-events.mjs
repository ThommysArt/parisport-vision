import { rotationLeader } from "../packages/model/courtSources.ts";
import { analyze } from "../packages/model/courtModel.ts";

const playerLines = [
  ["points", "pts", 19.5],
  ["assists", "assists", 4.5],
  ["rebounds", "rebounds", 5.5],
  ["threes", "threes", 1.5],
];

export function nbaEvents(
  g,
  history,
  scores,
  boxes,
  nbaOpening,
  shortLog = false,
) {
  const events = [];
  const sides = g.sides.map(({ id }) => ({
    id,
    name: "Team " + id,
    periods: [],
  }));
  const game = {
    id: "NBA:" + g.id,
    at: g.at,
    tour: "NBA",
    timed: true,
    state: "scheduled",
    sides,
    nbaOpening,
  };
  const logs = history.rows.map((rows) =>
    rows.map(({ game, side }) =>
      (boxes[game.id]?.[side.id] ?? []).map(
        ([id, pts, ast, reb, three, minutes]) => ({
          id,
          name: "Player " + id,
          pts,
          ast,
          reb,
          three,
          minutes,
        }),
      ),
    ),
  );
  const rosters = logs.map((games) =>
    games.slice(0, 5).filter((box) => box.length),
  );
  const report = {
    rosters,
    injuries: [undefined, undefined],
    sample: rosters.map((games) => games.length),
    leaderLogs: {},
  };
  const leaders = sides.map((_, i) => rotationLeader(report, i));
  for (const [i, player] of leaders.entries())
    if (player && !shortLog) {
      report.leaderLogs[player.id] = logs[i]
        .flat()
        .filter((p) => p.id === player.id);
    }
  const before = Date.parse(g.at) - 1;
  const model =
    scores &&
    analyze(game, [], before, 0, report, 1200, { before, history, scores });
  function count(key, label, line, actual) {
    const values = model?.lines.find((x) => x.label === label)?.values;
    events.push({
      key,
      line,
      actual,
      mean: values && values.reduce((x, y) => x + y, 0) / values.length,
      p: values && values.filter((x) => x > line).length / values.length,
    });
  }
  events.push({
    key: "winner",
    p: model?.wins.length ? model.wins : undefined,
    actual: Number(g.sides[1].points > g.sides[0].points),
  });
  count(
    "total points",
    "Total points",
    224.5,
    g.sides[0].points + g.sides[1].points,
  );
  for (const [i, s] of g.sides.entries()) {
    const name = sides[i].name;
    count("team points", name + " points", 111.5, s.points);
    count("team assists", name + " assists", 25.5, s.box.ast);
    count("team threes", name + " threes", 12.5, s.box.three);
    const player = leaders[i];
    const actual = boxes[g.id]?.[s.id]?.find((x) => x[0] === player?.id);
    playerLines.forEach(([key, label, line], k) =>
      count(
        "player " + key,
        player?.name + " " + label + " if active",
        line,
        actual?.[k + 1],
      ),
    );
  }
  // Include only earlier boxes. Aggregate the leader's production per
  // minute and how many points, assists, rebounds and threes the team allowed.
  const context = history.rows.flatMap((rows, i) => {
    const player = logs[i].flat().filter((p) => p.id === leaders[i]?.id);
    const minutes = player.reduce((n, p) => n + p.minutes, 0);
    const totals = (fn) => rows.reduce((n, r) => n + fn(r.opp), 0);
    return [
      rows.length,
      rows.length ? Math.min(7, g.time - rows[0].game.time) : 7,
      player.length,
      minutes / (player.length || 1),
      ...["pts", "ast", "reb", "three"].map(
        (k) => (36 * player.reduce((s, p) => s + p[k], 0)) / (minutes || 1),
      ),
      ...[
        totals((s) => s.points),
        ...["ast", "reb", "three"].map((k) => totals((s) => s.box[k])),
      ].map((x) => x / (rows.length || 1)),
    ];
  });
  return { tour: "NBA", id: g.id, day: Math.floor(g.time), events, context };
}
