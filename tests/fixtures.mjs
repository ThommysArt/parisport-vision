// Isolated CI only. No provider reads. Never overwrite an existing pack.
import { existsSync, writeFileSync } from "node:fs";
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { files } from "../ml/pack-files.mjs";
for (const name of files)
  if (existsSync("packages/model/" + name))
    throw Error("Run only in an empty test checkout. Found " + name);
const json = JSON.stringify;
const save = (name, value) =>
  writeFileSync("packages/model/" + name + ".json", json(value), {
    flag: "wx",
  });
const list = (length, f) => Array.from({ length }, (_, i) => f(i));
const asOf = "2026-12-13",
  cut = epoch(asOf);
const date = (d) => new Date((cut + d) * DAY + 14 * 3600000).toISOString();
const teams = {
  E0: ["Arsenal", "Liverpool", "Fulham", "Brentford"],
  SP1: ["Real Madrid", "Barcelona"],
  INT: [],
  CLUB: [],
};
const leagues = {},
  training = {},
  world = {},
  games = [],
  fixtures = [];
for (const [league, names] of Object.entries(teams)) {
  while (names.length < 16) names.push(league + " Team " + names.length);
  const rows = list(640, (i) => [
    i ? cut - 640 + i : epoch("2016-01-02"),
    names[i % 16],
    names[(i + 1 + (Math.floor(i / 16) % 15)) % 16],
    i % 4,
    Math.floor(i / 3) % 3,
    1.5,
    1,
    0,
    0,
  ]);
  const domestic = ["E0", "SP1"].includes(league);
  if (domestic) {
    training[league] = rows;
    leagues[league] = fit(
      rows,
      cut,
      league === "E0" ? "Premier League" : "La Liga",
    );
  } else world[league] = rows;
  for (let d = -1; d < 21; d++) {
    const i = (d + 16) % 16;
    const f = {
      league,
      home: names[i],
      away: names[(i + 1 + Math.floor((d + 1) / 16)) % 16],
      at: date(d),
      id: league + d,
      homeId: league + i,
      awayId: league + "away" + i,
    };
    if (domestic && d >= 0) fixtures.push(f);
    games.push({
      ...f,
      goals: [],
      reds: [],
      pressure: [1, 1],
      ...(d < 0
        ? { score: [0, 0] }
        : { quotes: [{ market: "result", side: "home", price: 1.75 }] }),
    });
  }
}
const model = { n: 1, accuracy: 0.5, logLoss: 1, brier: 0.25 };
const courtMetric = { n: 1, accuracy: 0.5, brier: 0.25, totalMAE: 5 };
const report = {
  ...model,
  model,
  previous: model,
  withoutPressureAndForm: model,
  baseline: model,
  matched: { n: 1, model, market: model },
  otherBrier: { bothScore: 0.25, "homeHandicap-1.5": 0.2 },
  calibration: { "over2.5": [{ lower: 0, n: 1, mean: 0.4, observed: 0 }] },
};
const context = {
  games,
  squads: {},
  profiles: {},
  newsDate: asOf,
  profileDate: asOf,
  samples: 0,
  validation: { validated: 0, goals: 0, loss: null, baseline: null },
};
save("snapshot", {
  testOnly: true,
  asOf,
  leagues,
  fixtures,
  context: json(context),
  training: json(training),
  world: json(world),
  players: {
    "Real Madrid": [{ name: "Mbappé", apps: 12, goals: 7, share: 0.3 }],
  },
  metrics: { all: report, E0: report, SP1: report },
});
const pool = {
  base: model,
  blend: model,
  deployed: model,
  trees: model,
  form: model,
  selected: model,
};
save("benchmark", {
  domestic: pool,
  INT: pool,
  CLUB: pool,
  NBA: { deployed: courtMetric, record: courtMetric },
  ATP: { deployed: courtMetric, record: courtMetric },
  WTA: { deployed: courtMetric, record: courtMetric },
});
save("court-evaluation", {
  asOf: "2026-10-01",
  NBA: courtMetric,
  ATP: courtMetric,
  WTA: courtMetric,
});
save("trees", {
  cutoff: cut,
  count: 2560,
  bias: 0.3,
  trees: [{ feature: 2, threshold: 0, low: -0.1, high: 0.1 }],
});
save("timing", {
  games: 0,
  goals: 0,
  intervals: Array(18).fill(1 / 18),
  cards: Array(18).fill(0.002),
  substitutions: Array(18).fill(0.1),
  strength: [0.6, 1, 1.6],
});
save("venues", { venues: {}, bases: {} });
save("historical-crests", {});
save("press", []);
save("scouting", {
  pack: json({ asOf, appearances: 0, summaries: 0, teams: {} }),
});
const NBA = {
  teams: Object.fromEntries(list(30, (i) => [i + 1, "Team " + i])),
  logos: {},
  games: {},
};
Object.assign(NBA.teams, { 2: "Boston Celtics", 17: "Brooklyn Nets" });
for (let i = 1; i <= 16; i++)
  NBA.games[i] = [
    date(-i),
    [2, 112, 26, 40, 12, 35, 42, 90, 20, 28, 28, 28, 28],
    [17, 108, 24, 44, 10, 30, 40, 85, 22, 27, 27, 27, 27],
  ];
const courts = { asOf, year: 2026, NBA };
for (const tour of ["ATP", "WTA"]) {
  const names =
    tour === "ATP"
      ? ["Carlos Alcaraz", "Jannik Sinner"]
      : ["Iga Swiatek", "Aryna Sabalenka"];
  courts[tour] = Object.fromEntries(
    list(30, (i) => [
      names[i] ??
        "Entrant " +
          String.fromCharCode(65 + (i % 26)) +
          "X".repeat(Math.floor(i / 26)),
      {
        rating: [1500 + i],
        all: [15, 7, 800, 500, 350, 160, 50, 20, 800, 290, 35, 60],
        bio: [181, 25, 20261201, 20190101, 90],
      },
    ]),
  );
  save(tour.toLowerCase() + "-serve", { base: tour === "ATP" ? 0.64 : 0.58 });
  save(tour.toLowerCase() + "-pairs", { pairs: "{}" });
}
save("court-data", courts);
save("passing", {
  asOf,
  teams: { "Boston Celtics": [300, 40], "Brooklyn Nets": [290, 39] },
});
save("nba-fit", {
  games: 0,
  cutoff: asOf,
  drift: 0,
  intercept: 110,
  mean: Array(23).fill(0),
  weights: [2, ...Array(22).fill(0)],
});
const players = list(6, (i) => [
  "Guard " + i,
  "G",
  1,
  "25",
  String(10 + i),
  "4",
  "3",
  "2-5",
  "4-8",
  "0-0",
  "1",
  "1",
  "0",
  "0",
  "1",
  "0",
  "+1",
]);
const nba = {
  example: {
    scores: [100, 96],
    players: [players, players],
    late: [2, 0],
    second: [50, 48],
    bench: [20, 20],
    lead: [6, 5],
    stats: {},
    streak: [8, 6],
    periods: Object.fromEntries(list(4, (i) => [i + 1 + ".1", [25, 24]])),
  },
};
save("result-supplements", {
  nba: json(nba),
  football: json({ "E0|A|B": [asOf, [1, 0], null, Array(8).fill(["0", "0"])] }),
});
// Encode invented straight-point games with alternating servers.
const tape = {},
  ATP = {};
function match(day, win, lose, a, b) {
  const norm = (s) => s.toLowerCase().replaceAll(" ", "");
  const key = [norm(win) + ":" + a, norm(lose) + ":" + b].sort().join("|");
  const games = [];
  for (const [i, n] of a.entries()) {
    const winner = Number(n < b[i]),
      min = Math.min(n, b[i]);
    const order = [
      ...list(min * 2, (j) => j % 2),
      ...Array(Math.abs(n - b[i])).fill(winner),
    ];
    for (const [j, w] of order.entries()) {
      const flag = (games.length % 2) + 2 * w;
      games.push((flag + "37").repeat(j === 12 ? 7 : 4));
    }
  }
  (tape[key] ??= []).push([
    day,
    norm(win),
    "Hard",
    "",
    "Test",
    games.join("."),
    [Array(6).fill(1), Array(6).fill(1)],
    [win, lose, "Test Open", "F", "3", ""],
    [a, b],
  ]);
  const line = [
    60, 70, 50, 63, 5, 2, 60, 35, 50, 70, 30, 8, 2, 3, 5, 65, 110, 45, 25, 14,
  ];
  (ATP[key] ??= []).push([
    day,
    norm(win),
    line,
    [...line.slice(0, 9), 60, 25, 7, ...line.slice(12)],
    "Hard",
    90,
    "O",
    "R",
    "R",
    "3",
    "4",
    "F",
    "",
    ["Test Open", "32", "3"],
    [],
    [],
    [win, lose, day, "1", a.map((n, i) => n + "-" + b[i]).join(" ")],
  ]);
}
match(
  "20260712",
  "Jannik Sinner",
  "Alexander Zverev",
  [6, 7, 6, 6],
  [7, 6, 3, 4],
);
for (const day of ["20260310", "20260510"])
  match(day, "Rafael Jodar", "Arthur Fils", [7, 6], [5, 2]);
match("20261120", "Lorenzo Musetti", "Rafael Jodar", [6, 6], [3, 4]);
save("chart-m", { tape: json(tape) });
save("chart-w", { tape: "{}" });
save("tennis-reports", { rates: json({ ATP, WTA: {} }) });
