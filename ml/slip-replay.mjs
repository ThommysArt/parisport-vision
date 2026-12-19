// Offline validation. Never use match results to generate candidates. Kickoff
// times are unavailable in the training rows, so compare whole UTC days.
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { attach } from "../packages/model/specialists.ts";
import {
  rank,
  isMajor,
  shortlist,
  estimatedOdds,
  selection,
} from "../packages/model/slip.ts";
import { bookMarkets } from "../packages/model/book.ts";
import { adjusted, playerPool } from "../packages/model/context.ts";
import scouting from "../packages/model/scouting.json" with { type: "json" };

const training = JSON.parse(snapshot.training);
// Optional opening prices from the local Football-Data archive. Each method
// sees the same book, fixtures and price window. This compares one market
// per fixture before any slip-level risk gates. No closing prices or results
// are included in the input.
import { readFileSync } from "node:fs";
import { confidence, marketScore } from "../packages/model/slip.ts";
const archive = new Map();
if (process.env.RAW)
  for (const season of ["2526", "2627"])
    for (const code of Object.keys(training)) {
      const [header, ...lines] = readFileSync(
        process.env.RAW + "/" + season + "/" + code + ".csv",
        "utf8",
      )
        .trim()
        .split(/\r?\n/);
      const keys = header.split(",");
      for (const line of lines) {
        const fields = line.split(","),
          v = (k) => fields[keys.indexOf(k)];
        const [d, m, y] = v("Date").split("/").map(Number);
        const day = Date.UTC(y < 100 ? 2000 + y : y, m - 1, d) / DAY;
        const id = JSON.stringify([code, day, v("HomeTeam"), v("AwayTeam")]);
        const quotes = ["home", "draw", "away"].map((side, i) => ({
          market: "result",
          side,
          price: +v("B365" + "HDA"[i]),
        }));
        for (const side of ["over", "under"])
          quotes.push({
            market: "total",
            side,
            line: 2.5,
            price: +v("B365" + (side === "over" ? ">" : "<") + "2.5"),
          });
        if (quotes.some((q) => !(q.price > 1))) continue;
        const spread = +v("AHh");
        if (Math.abs(spread) % 1 === 0.5 && Math.abs(spread) <= 2.5) {
          for (const side of ["home", "away"]) {
            const price = +v(side === "home" ? "B365AHH" : "B365AHA");
            if (price > 1)
              quotes.push({
                market: "handicap",
                side,
                line: side === "home" ? spread : -spread,
                price,
              });
          }
        }
        archive.set(id, quotes);
      }
    }
const methods = {
  lower: confidence,
  median: (p) =>
    [p.probability, p.alternative, p.marketProbability].sort(
      (a, b) => a - b,
    )[1],
  blend: marketScore,
  cautious: (p) => (confidence(p) + p.marketProbability) / 2,
  floor: (p) => Math.min(confidence(p), p.marketProbability),
  market: (p) => p.marketProbability,
};
function compare(markets, results, t) {
  for (const choices of markets.values()) {
    const opts = choices.filter(
      (p) =>
        p.marketProbability && p.alternative && p.price >= 1.3 && p.price <= 4,
    );
    if (!opts.length) continue;
    for (const [name, score] of Object.entries(methods)) {
      const p = opts.reduce((a, b) => (score(b) > score(a) ? b : a));
      const season = t < epoch("2026-07-01") ? "2526" : "2627";
      record(season + " " + name, [p], results);
      if (isMajor(p.game)) record(season + " major " + name, [p], results);
    }
  }
}

const end = epoch(snapshot.asOf);
const groups = new Map();
function settled(p, [x, y]) {
  const diff = p.side === "home" ? x - y : y - x;
  switch (p.market) {
    case "result":
      return p.side === "draw" ? x === y : diff > 0;
    case "handicap":
      return diff + p.line > 0;
    case "total":
      return p.side === "over" ? x + y > p.line : x + y < p.line;
    case "both":
      return (x > 0 && y > 0) === (p.label === "Both to score · Yes");
    default:
      throw Error(p.label);
  }
}
function record(key, picks, results) {
  if (!picks.length) return;
  const stats = groups.get(key) ?? { n: 0, hits: 0, expected: 0 };
  stats.n++;
  stats.hits += Number(picks.every((p) => settled(p, results.get(p.game.id))));
  stats.expected += picks.reduce((v, p) => v * p.probability, 1);
  groups.set(key, stats);
}
for (let start = epoch("2025-08-01"); start < end;) {
  const date = new Date(start * DAY);
  const stop = Math.min(
    end,
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) / DAY,
  );
  const leagues = {},
    dates = new Map(),
    results = new Map();
  for (const [league, rows] of Object.entries(training)) {
    if (league === "INT" || league === "CLUB") continue;
    const history = rows.filter((r) => r[0] < start);
    const test = rows.filter((r) => r[0] >= start && r[0] < stop);
    if (!history.length || !test.length) continue;
    const l = (leagues[league] = fit(history, start, league));
    attach(l, history, start);
    for (const [t, home, away, x, y, , , , , neutral] of test) {
      const games = dates.get(t) ?? [];
      const id = JSON.stringify([league, t, home, away]);
      games.push({
        id,
        home,
        away,
        league,
        neutral: !!neutral,
        at: new Date((t + 0.5) * DAY).toISOString(),
        goals: [],
        reds: [],
        pressure: [-1, -1],
      });
      results.set(id, [x, y]);
      dates.set(t, games);
    }
  }
  for (const [t, games] of dates) {
    const context = {
      games,
      squads: {},
      profiles: {},
      newsDate: date.toISOString().slice(0, 10),
    };
    const { top } = rank(
      { context, leagues, checked: {} },
      {},
      {},
      { min: 1.3, max: 4, count: 3 },
      t * DAY,
    );
    if (archive.size) {
      const priced = games
        .filter((g) => archive.has(g.id))
        .map((g) => ({ ...g, quotes: archive.get(g.id) }));
      const checked = {
        [new Date(t * DAY).toISOString().slice(0, 10)]: t * DAY,
      };
      const { markets } = rank(
        { context: { ...context, games: priced }, leagues, checked },
        {},
        {},
        { min: 1.3, max: 4, count: 3 },
        t * DAY,
      );
      compare(markets, results, t);
    }
    for (const major of [false, true]) {
      const pool = major ? top.filter((p) => isMajor(p.game)) : top;
      const name = major ? "Major" : "All";
      if (pool.length < 3) continue;
      record(name + " · three requested", pool.slice(0, 3), results);
      const short = shortlist(pool, 3);
      if (short.length)
        record(name + " · shortlist of " + short.length, short, results);
      else
        record(
          name + " · no shortlist, first candidate",
          pool.slice(0, 1),
          results,
        );
    }
  }
  start = stop;
}
for (const [name, { n, hits, expected }] of groups)
  console.log(name, { n, hits, observed: hits / n, forecast: expected / n });

// A separate reconstruction check on pre-match packs. Hide BOTH sides of
// each nontrivial handicap; never use the target lines to fit their own prices.
const context = JSON.parse(snapshot.context);
context.scouting = JSON.parse(scouting.pack);
const players = playerPool(context.scouting, snapshot.players);
const errors = [];
for (const [code, l] of Object.entries(snapshot.leagues))
  if (training[code]) attach(l, training[code], end);
for (const g of context.games) {
  const l = snapshot.leagues[g.league];
  if (
    !l?.teams[g.home] ||
    !l.teams[g.away] ||
    !g.quotes?.length ||
    Date.parse(g.at) <= end * DAY
  )
    continue;
  const prices = bookMarkets(g.quotes.filter((q) => q.market !== "handicap"));
  if (!prices) continue;
  const { m } = adjusted(l, g, context, players, [], end * DAY);
  for (const q of g.quotes.filter(
    (q) => q.market === "handicap" && Math.abs(q.line) > 1,
  )) {
    const pair = [m, prices].map((model) =>
      estimatedOdds(selection(g, model, q).probability),
    );
    if (pair.every((v) => v > 1))
      errors.push(pair.map((v) => Math.abs(v - q.price)));
  }
}
if (errors.length)
  console.log("Masked handicap prices", {
    n: errors.length,
    meanAbsoluteError: [0, 1].map(
      (i) => errors.reduce((s, row) => s + row[i], 0) / errors.length,
    ),
  });
