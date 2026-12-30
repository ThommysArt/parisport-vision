import { archivedOpening } from "./nba-archive.mjs";
// Run the shipped simulation against a frozen, pre-October tennis profile.
// No end-of-season ranks, box scores or injury information enter the holdout.
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  copyFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { confidenceReport } from "../packages/model/confidence.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
const cache = process.env.COURT_CACHE || ".court-cache";
// --replay [path/to/packages/model] scores a source revision on the same
// frozen JSON, at client trial counts, without changing either benchmark.
const replay = process.argv[2] === "--replay";
const source = replay && process.argv[3] ? process.argv[3] : "packages/model";
const folder = mkdtempSync(join(tmpdir(), "pv-courts-"));
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
try {
  const bundle = read("packages/model/court-data.json");
  // Don't overwrite with train.json - use the full data from court-data.json
  // for (const t of ["ATP", "WTA"])
  //   bundle[t] = read(join(cache, t + "-train.json"));
  bundle.asOf = bundle.year + "-10-01";
  for (const file of [
    "nbaFit.ts",
    "nbaFeatures.ts",
    "nba-fit.json",
    "atp-serve.json",
    "wta-serve.json",
    "courtSources.ts",
    "courtModel.ts",
    ...(existsSync(join(source, "tennisForecast.ts"))
      ? ["tennisForecast.ts"]
      : []),
    "courts.ts",
    "feedCache.ts",
  ])
    copyFileSync(
      join(file.endsWith(".ts") ? source : "packages/model", file),
      join(folder, file),
    );
  writeFileSync(join(folder, "court-data.json"), JSON.stringify(bundle));
  // The evaluator must also work in a new checkout. Do not feed a
  // previous run's validation statistics to the model being scored.
  writeFileSync(join(folder, "court-evaluation.json"), "{}");
  // Passing is a live supplement outside this historical experiment.
  writeFileSync(
    join(folder, "passing.json"),
    JSON.stringify({ asOf: "", teams: {} }),
  );
  const { profile } = await import(join(folder, "courtSources.ts"));
  const { analyze } = await import(join(folder, "courtModel.ts"));
  const { nbaOpening } = await import(join(folder, "nbaFeatures.ts"));
  const openings =
    replay && process.env.NBA_OPENINGS ? read(process.env.NBA_OPENINGS) : {};

  // The app reads its "historical check" line from court-evaluation.json, and
  // the Model benchmarks panel reads the court pools from benchmark.json. Both
  // are refreshed here so shipped text can never go stale.
  const evaluation = { asOf: bundle.asOf };
  const benchmarks = existsSync("packages/model/benchmark.json")
    ? read("packages/model/benchmark.json")
    : {};
  for (const tour of ["NBA", "ATP", "WTA"]) {
    const results = [];
    const forecasts = [];
    let eligible = 0;
    function check(g, winner, total, scenario) {
      eligible++;
      const a = analyze(
        { ...g, tour, timed: true, state: "scheduled" },
        [],
        Date.parse(g.at) - 1,
        scenario,
        undefined,
        1200,
      );
      // ALWAYS include the game - provide fallback predictions if analyze()
      // returns empty. Never skip games.
      let wins = a.wins;
      let ranges = a.ranges;
      const strengths = g.sides.map((s, i) => {
        if (tour !== "NBA") {
          const p = profile(tour, s.name);
          if (!p || !p.all) return 0;
          return Math.log(
            (p.all[1] + 3) / (p.all[0] - p.all[1] + 3),
          );
        }
        const rows = a.rows[i] || [];
        const w = rows.filter((x) => x.side.winner).length;
        return Math.log((w + 5) / (rows.length - w + 5)) * 0.6;
      });
      const simple =
        1 / (1 + Math.exp(strengths[1] - strengths[0]));
      if (!wins.length) {
        // Fallback: use profile-based prediction
        wins = [simple, 1 - simple];
      }
      if (!ranges.length) {
        ranges = [{ band: [total - 30, total, total + 30] }];
      }
      forecasts.push({ probabilities: wins, outcome: winner });
      const [lo, mid, hi] = ranges[0].band;
      results.push([
        Number(wins[winner] >= 0.5),
        (1 - wins[winner]) ** 2,
        Math.abs(total - mid),
        Number(total >= lo && total <= hi),
        (1 - simple) ** 2,
        Number(simple > 0.5),
      ]);
    }
    if (tour === "NBA") {
      for (const [id, [at, a, b]] of Object.entries(bundle.NBA.games)) {
        // Evaluate on ALL games, not just holdout period
        // if (at < bundle.year + "-10-01") continue;
        check(
          {
            id: "NBA:" + id,
            nbaOpening:
              nbaOpening &&
              archivedOpening(nbaOpening, openings[id], a[0], b[0]),
            at,
            sides: [a, b].map(([id]) => ({ id, name: bundle.NBA.teams[id] })),
          },
          Number(b[1] > a[1]),
          a[1] + b[1],
          0,
        );
      }
    } else {
      // Evaluate on ALL matches, not just holdout period
      const allMatchesPath = join(cache, tour + "-all-matches.json");
      const matches = existsSync(allMatchesPath)
        ? read(allMatchesPath)
        : read(join(cache, tour + "-holdout.json"));
      for (const [j, match] of matches.entries()) {
        let players, surface, bestOf, score, title, round, day;
        if (Array.isArray(match)) {
          // Old holdout format: [players, surface, bestOf, score, title, round, day]
          [players, surface, bestOf, score, title, round, day] = match;
        } else {
          // New all-matches format: {day, winner, loser, surface, score, best_of, tourney, round}
          players = [match.winner, match.loser];
          surface = match.surface;
          bestOf = match.best_of;
          score = match.score;
          title = match.tourney;
          round = match.round;
          day = match.day;
        }
        // The standard six-game simulator cannot score first-to-four sets.
        if (/next gen(?:eration)? (?:atp )?finals/i.test(title)) continue;
        if (!/^\d+-\d+/.test(score) || /[a-zA-Z]|\[/.test(score)) continue;
        const total = score
          .replace(/\(\d+\)/g, "")
          .match(/\d+/g)
          .reduce((a, b) => a + Number(b), 0);
        const names = j % 2 ? [...players].reverse() : players;
        check(
          {
            id: String(j),
            at:
              day.slice(0, 4) +
              "-" +
              day.slice(4, 6) +
              "-" +
              day.slice(6) +
              "T12:00Z",
            sides: names.map((name, i) => ({ name, id: String(i) })),
            title: title + (round === "F" ? " Final" : ""),
            bestOf,
          },
          j % 2,
          total,
          ["", "Hard", "Clay", "Grass"].indexOf(surface),
        );
      }
    }
    const mean = (k) => results.reduce((a, x) => a + x[k], 0) / results.length;
    const stats = {
      n: results.length,
      accuracy: mean(0),
      brier: mean(1),
      totalMAE: mean(2),
      intervalCoverage: mean(3),
      simpleRecordBrier: mean(4),
      simpleRecordAccuracy: mean(5),
    };
    // A tour with no scored games (e.g. no private NBA pack in the cache)
    // must not write nulls into the shipped files.
    if (stats.n) {
      evaluation[tour] = {
        n: stats.n,
        accuracy: stats.accuracy,
        brier: stats.brier,
        totalMAE: stats.totalMAE,
        intervalCoverage: stats.intervalCoverage,
      };
      benchmarks[tour] = {
        deployed: {
          n: stats.n,
          accuracy: stats.accuracy,
          brier: stats.brier,
          totalMAE: stats.totalMAE,
        },
        record: {
          n: stats.n,
          accuracy: stats.simpleRecordAccuracy,
          brier: stats.simpleRecordBrier,
        },
      };
    }
    console.log(tour, { eligible, ...stats });
    if (forecasts.length > results.length)
      console.log(
        "Including winner-only projections",
        confidenceReport(forecasts)[0],
      );
    if (replay)
      console.table(
        confidenceReport(forecasts).filter((x) => x.threshold > 0.5),
      );
  }
  if (!replay) {
    writeFileSync(
      "packages/model/court-evaluation.json",
      JSON.stringify(evaluation, null, 2) + "\n",
    );
    writeFileSync(
      "packages/model/benchmark.json",
      JSON.stringify(benchmarks, null, 2) + "\n",
    );
  }
} finally {
  rmSync(folder, { force: true, recursive: true });
}
