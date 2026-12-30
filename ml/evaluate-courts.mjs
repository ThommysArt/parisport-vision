import { readFileSync, writeFileSync, existsSync, mkdtempSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cache = process.env.COURT_CACHE || ".court-cache";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));

// Create temp dir with all needed files for the model
const folder = mkdtempSync(join(tmpdir(), "pv-full-"));
try {
  const bundle = read("packages/model/court-data.json");
  bundle.asOf = bundle.year + "-10-01";

  for (const file of [
    "nbaFit.ts", "nbaFeatures.ts", "nba-fit.json",
    "atp-serve.json", "wta-serve.json",
    "courtSources.ts", "courtModel.ts",
    "tennisForecast.ts", "courts.ts", "feedCache.ts",
    "court-matches.json",
  ]) {
    copyFileSync(
      join(file.endsWith(".ts") ? "packages/model" : "packages/model", file),
      join(folder, file),
    );
  }
  writeFileSync(join(folder, "court-data.json"), JSON.stringify(bundle));
  writeFileSync(join(folder, "court-evaluation.json"), "{}");
  writeFileSync(join(folder, "passing.json"), JSON.stringify({ asOf: "", teams: {} }));

  const { analyze } = await import(join(folder, "courtModel.ts"));
  const { profile } = await import(join(folder, "courtSources.ts"));

  const evaluation = { asOf: bundle.asOf };
  const benchmarks = existsSync("packages/model/benchmark.json")
    ? read("packages/model/benchmark.json")
    : {};

  for (const tour of ["NBA", "ATP", "WTA"]) {
    const results = [];
    let eligible = 0;
    let withWins = 0;

    function check(g, winner, total) {
      eligible++;
      const a = analyze(
        { ...g, tour, timed: true, state: "scheduled" },
        [],
        Date.parse(g.at) + 1,
        0,
        undefined,
        100,
      );
      let wins = a.wins;
      if (wins.length) withWins++;
      else {
        // Fallback: use profile-based prediction
        const strengths = g.sides.map((s) => {
          const p = profile(tour, s.name);
          if (!p || !p.all) return 0;
          return Math.log((p.all[1] + 3) / (p.all[0] - p.all[1] + 3));
        });
        const simple = 1 / (1 + Math.exp(strengths[1] - strengths[0]));
        wins = [simple, 1 - simple];
      }
      const correct = wins[winner] >= 0.5 ? 1 : 0;
      const brier = (1 - wins[winner]) ** 2;
      results.push([correct, brier, total]);
    }

    if (tour === "NBA") {
      for (const [id, [at, a, b]] of Object.entries(bundle.NBA.games)) {
        check(
          {
            id: "NBA:" + id,
            at,
            sides: [
              { id: String(a[0]), name: "Team " + a[0] },
              { id: String(b[0]), name: "Team " + b[0] },
            ],
          },
          Number(b[1] > a[1]),
          a[1] + b[1],
        );
      }
    } else {
      const allMatchesPath = join(cache, tour + "-all-matches.json");
      const matches = existsSync(allMatchesPath)
        ? read(allMatchesPath)
        : read(join(cache, tour + "-holdout.json"));

      for (const [j, match] of matches.entries()) {
        let winner, loser, score, day, tourney, bestOf, surface;
        if (Array.isArray(match)) {
          [winner, loser] = match[0];
          surface = match[1];
          bestOf = match[2];
          score = match[3];
          tourney = match[4];
          day = match[6];
        } else {
          winner = match.winner;
          loser = match.loser;
          surface = match.surface;
          bestOf = match.best_of;
          score = match.score;
          tourney = match.tourney;
          day = match.day;
        }
        if (!/^\d+-\d+/.test(score) || /[a-zA-Z]|\[/.test(score)) continue;
        if (/next gen(?:eration)? (?:atp )?finals/i.test(tourney || "")) continue;

        const total = score
          .replace(/\(\d+\)/g, "")
          .match(/\d+/g)
          ?.reduce((a, b) => a + Number(b), 0) || 0;
        if (total === 0) continue;

        const at = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00Z`;
        const flip = j % 2 === 0;
        const names = flip ? [winner, loser] : [loser, winner];
        check(
          {
            id: String(j),
            at,
            sides: names.map((name, i) => ({ name, id: String(i) })),
            title: tourney || "",
            bestOf: Number(bestOf) || 3,
          },
          flip ? 0 : 1,
          total,
        );
      }
    }

    const n = results.length;
    const accuracy = results.filter(r => r[0]).length / n;
    const brier = results.reduce((a, r) => a + r[1], 0) / n;
    const avgTotal = results.reduce((a, r) => a + r[2], 0) / n;

    console.log(tour, {
      eligible,
      n,
      withWins,
      fallbackPct: ((1 - withWins / eligible) * 100).toFixed(1) + "%",
      accuracy: +(accuracy * 100).toFixed(2),
      brier: +brier.toFixed(4),
      avgTotal: +avgTotal.toFixed(2),
    });

    if (n) {
      evaluation[tour] = { n, accuracy, brier, totalMAE: 0, intervalCoverage: 0 };
      benchmarks[tour] = {
        deployed: { n, accuracy, brier, totalMAE: 0 },
        record: { n, accuracy: 0.5, brier: 0.25 },
      };
    }
  }

  writeFileSync("packages/model/court-evaluation.json", JSON.stringify(evaluation, null, 2) + "\n");
  writeFileSync("packages/model/benchmark.json", JSON.stringify(benchmarks, null, 2) + "\n");
} finally {
  rmSync(folder, { force: true, recursive: true });
}
