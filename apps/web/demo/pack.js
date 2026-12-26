// A small fictional season that rolls forward when the page loads.
// Its contents are entirely independent of the test harness and release pack.
import { fit, DAY } from "@vision/model/fit";
const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const now = Date.now();
const cut = Math.floor(now / DAY);
const asOf = new Date(now).toISOString().slice(0, 10);
const leagues = {},
  training = {},
  world = {},
  games = [];
const names = [
  "Northport",
  "Vale Athletic",
  "Redbridge",
  "Riverside",
  "Quay City",
  "Westgate",
  "Summit",
  "Oak Union",
  "Bay Rovers",
  "Pine Hill",
  "Goldhaven",
  "Riverbank",
];
let seed = 2487;
const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const [pool, league] of ["E0", "SP1", "INT", "CLUB"].entries()) {
  const teams = names.map((name) => name + ["", " CF", " Isles", " SC"][pool]);
  const rows = list(540, (i) => {
    const h = i % teams.length,
      a = (h + 1 + (Math.floor(i / teams.length) % 11)) % teams.length;
    const x = Math.floor(roll() * ((h % 3) + 3)),
      y = Math.floor(roll() * ((a % 3) + 2));
    return [
      cut - 540 + i,
      teams[h],
      teams[a],
      x,
      y,
      x + roll(),
      y + roll(),
      Math.floor(x / 2),
      Math.floor(y / 2),
    ];
  });
  if (pool < 2) {
    training[league] = rows;
    leagues[league] = fit(rows, cut, ["Premier League", "La Liga"][pool]);
  } else world[league] = rows;
  for (let d = -3; d < 21; d++) {
    const i = (2 * d + teams.length) % teams.length;
    const kickoff = new Date(now);
    kickoff.setDate(kickoff.getDate() + d);
    kickoff.setHours(16 + pool * 2, 0, 0, 0);
    if (!d && kickoff.getTime() <= now) kickoff.setHours(23, 59, 59, 999);
    games.push({
      id: league + d,
      league,
      home: teams[i],
      away: teams[i + 1],
      homeId: league + i,
      awayId: league + (i + 1),
      at: kickoff.toISOString(),
      goals: [],
      reds: [],
      ...(d < 0
        ? { score: [2, 1], pressure: [2, 1] }
        : pool < 2
          ? {
              quotes: ["home", "draw", "away"].map((side, i) => ({
                market: "result",
                side,
                price: [2.15, 3.3, 3.5][i],
              })),
            }
          : {}),
    });
  }
}
const metric = { n: 120, accuracy: 0.55, brier: 0.58, logLoss: 1 };
const court = { n: 80, accuracy: 0.6, brier: 0.23, totalMAE: 5 };
const pool = { base: metric, deployed: metric };
const NBA = {
  teams: { 1: "Vale Comets", 2: "Harbor Owls" },
  logos: {},
  games: {},
};
for (let i = 1; i <= 24; i++)
  NBA.games[i] = [
    new Date(now - i * DAY).toISOString(),
    [1, 112, 26, 40, 12, 35, 42, 90, 20, 28, 28, 28, 28],
    [2, 108, 24, 44, 10, 30, 40, 85, 22, 27, 27, 27, 27],
  ];
const courts = { asOf, year: new Date(now).getFullYear(), NBA };
for (const tour of ["ATP", "WTA"]) {
  const players =
    tour === "ATP" ? ["Evan Mora", "Kai Alden"] : ["Iris Dale", "Lena Grove"];
  courts[tour] = Object.fromEntries(
    players.map((name, i) => [
      name,
      {
        rating: [1580 - i * 65],
        points: i
          ? [-0.01, -0.01, 0, -0.02, -0.01]
          : [0.02, 0.01, 0.03, 0.01, 0.02],
        all: [15, 7, 800, 500, 350, 160, 50, 20, 800, 290, 35, 60],
        bio: [181, 25, 20250101, 20190101, 90],
      },
    ]),
  );
}
const json = JSON.stringify;
const context = {
  games,
  squads: {},
  profiles: {},
  newsDate: asOf,
  profileDate: asOf,
  samples: 0,
  validation: { validated: 0, goals: 0, loss: null, baseline: null },
};
export default {
  snapshot: {
    demoOnly: true,
    asOf,
    leagues,
    fixtures: games.filter((g) => !g.score),
    training: json(training),
    world: json(world),
    context: json(context),
    players: {},
    metrics: { all: { n: 120, model: metric } },
  },
  scouting: { pack: json({ asOf, appearances: 0, summaries: 0, teams: {} }) },
  timing: {
    games: 0,
    goals: 0,
    intervals: Array(18).fill(1 / 18),
    cards: Array(18).fill(0.002),
    substitutions: Array(18).fill(0.1),
    strength: [0.6, 1, 1.6],
  },
  press: [],
  trees: { cutoff: cut, count: 0, bias: 0.25, trees: [] },
  venues: { venues: {}, bases: {} },
  benchmark: {
    domestic: pool,
    INT: pool,
    CLUB: pool,
    NBA: { deployed: court },
    ATP: { deployed: court },
    WTA: { deployed: court },
  },
  "historical-crests": {},
  "court-data": courts,
  "court-evaluation": { asOf, NBA: court, ATP: court, WTA: court },
  "nba-fit": {
    games: 0,
    cutoff: asOf,
    drift: 0,
    intercept: 110,
    mean: Array(23).fill(0),
    weights: [2, ...Array(22).fill(0)],
  },
  "atp-serve": { base: 0.64 },
  "wta-serve": { base: 0.58 },
  "atp-pairs": { pairs: "{}" },
  "wta-pairs": { pairs: "{}" },
  passing: { asOf, teams: {} },
  "chart-m": { tape: "{}" },
  "chart-w": { tape: "{}" },
  "tennis-reports": { rates: json({ ATP: {}, WTA: {} }) },
  "result-supplements": { nba: "{}", football: "{}" },
};
