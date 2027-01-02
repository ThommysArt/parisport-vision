// Strength-coefficient audit for the tennis simulation. Reruns the shipped
// point-level simulation against the frozen pre-October profiles with recent
// match feeds built from the same public season files the profiles come from,
// and scores the post-October holdout, so the form-sensitive constants get
// the same sweep treatment as the football ridge and the NBA L2 penalty.
// Run from the repository root after generating the profiles with
// `python3 ml/courts.py` (which date-prefixes the current season's CSVs).
//
//   node ml/tennis-replay.mjs
//
// Use --compare for the 1,200-draw comparison of the rating layers.
// The short app feed covers seven previous days. Tournament start dates
// cannot establish the order of rounds, so entries on the same day stay out.
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { confidenceReport } from "../packages/model/confidence.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";
const cache = process.env.COURT_CACHE || ".court-cache";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));

// [name, [from, to]] pairs applied to packages/model/courtModel.ts. Each
// `from` must appear verbatim in the source or the run aborts.
const compare = process.argv.includes("--compare");
const form = process.argv.includes("--form");
const length = process.argv.includes("--length");
const baseForm = ["const correction = calibrated ? formAdjustment(g.tour, features) : 0;", "const correction = 0;"];
const previous = [
  baseForm,
  ['!ranked && g.tour === "ATP"', "false"],
  ["const career = calibrated", "const career = false"],
  ["const scale = career || opponentGap !== undefined ? 0.85 : 1;", "const scale = 1;"],
  ["const forecast = live", "const forecast = true"],
];
const pointStats = [
  "point stats",
  [
    ...previous,
    ['const mix = g.tour === "ATP" ? 0.25 : 0.5;', "const mix = 0;"],
    ["ratings: calibrated ? stats?.points : undefined", "ratings: undefined"],
  ],
];
const variants = [
  pointStats,
  ["previous blend", [...previous, ["ratings: calibrated ? stats?.points : undefined", "ratings: undefined"]]],
  ["point ratings", previous],
  ["career model", [baseForm]],
  ["shipped", []],
  ["trend 0.0015", [["0.003 * trend", "0.0015 * trend"]]],
  ["trend 0.0045", [["0.003 * trend", "0.0045 * trend"]]],
  [
    "no rank",
    [["rank: p.rank,", "rank: undefined,"]],
  ],
  [
    "workload 0",
    [["0.00035 * Math.max(0, workload - 45)", "0 * Math.max(0, workload - 45)"]],
  ],
  [
    "pressure 0",
    [["(final || slam ? 0.07 : 0.025)", "(final || slam ? 0 : 0)"]],
  ],
  [
    "prior 600",
    [
      ["prior * 350) / (val(2) + 350)", "prior * 600) / (val(2) + 600)"],
      ["(val(9) + (1 - base) * 350) / (val(8) + 350)", "(val(9) + (1 - base) * 600) / (val(8) + 600)"],
    ],
  ],
];

function csvRows(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (field || row.length) { row.push(field); rows.push(row); row = []; field = ""; }
      if (c === "\r" && text[i + 1] === "\n") i++;
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function parseSets(score) {
  if (!score || /[a-zA-Z]/.test(score.replace(/\(\d+\)/g, ""))) return null;
  const sets = [];
  for (const part of score.split(/\s+/)) {
    const m = part.replace(/\(\d+\)/g, "").match(/^(\d+)-(\d+)$/);
    if (!m) return null;
    sets.push([+m[1], +m[2]]);
  }
  return sets.length ? sets : null;
}

function loadMatches(tour, year, date) {
  const file = tour === "WTA" ? year + "_wta.csv" : year + ".csv";
  const [header, ...lines] = csvRows(readFileSync(join(cache, date + file), "utf8"));
  const idx = Object.fromEntries(header.map((h, i) => [h, i]));
  const matches = [];
  for (const r of lines) {
    const sets = parseSets(r[idx.score]);
    if (!sets) continue; // retirements, walkovers, odd formats
    const day = r[idx.tourney_date];
    const at = day.slice(0, 4) + "-" + day.slice(4, 6) + "-" + day.slice(6) + "T12:00Z";
    matches.push({
      day, at, timestamp: Date.parse(at),
      winner: r[idx.winner_name],
      loser: r[idx.loser_name],
      wrank: +(r[idx.winner_rank] || 0),
      lrank: +(r[idx.loser_rank] || 0),
      sets,
      bestOf: +r[idx.best_of] || 3,
      title: r[idx.tourney_name],
      round: r[idx.round],
    });
  }
  return matches;
}

const bundle = read("packages/model/court-data.json");
const snapshot = bundle.asOf;
for (const t of ["ATP", "WTA"]) {
  bundle[t] = read(join(cache, t + "-train.json"));
  if (!Object.values(bundle[t]).some((p) => p.points?.length === 5))
    console.warn(
      t + " profiles lack point ratings. The shipped model will use the previous blend. Rebuild with ml/courts.py for the full comparison.",
    );
}
bundle.asOf = bundle.year + "-10-01";

const SHIPPED = [
  "nbaFit.ts",
  "nbaFeatures.ts",
  "nba-fit.json",
  "atp-serve.json",
  "wta-serve.json",
  "courtSources.ts",
  "courtModel.ts",
  "playerScenarios.ts",
  "events.ts",
  "paths.ts",
  "tennisForecast.ts",
  "courts.ts",
  "feedCache.ts",
  "passing.json",
  "court-evaluation.json",
];
const base = mkdtempSync(join(tmpdir(), "pv-tennis-base-"));
for (const file of SHIPPED)
  copyFileSync("packages/model/" + file, join(base, file));
writeFileSync(join(base, "court-data.json"), JSON.stringify(bundle));

// Recent completed singles feed the trend and workload terms, exactly as the
// running app does; without them those coefficients are unverifiable.
const matches = {
  ATP: loadMatches("ATP", bundle.year, snapshot),
  WTA: loadMatches("WTA", bundle.year, snapshot),
};

// --form exports original and revised winner probabilities. The temporary
// copy exposes just the predictors used in the correction for refitting.
const forecastsByMatch = {};
for (const [name, replacements] of length ? variants.slice(4, 5) : form ? variants.slice(3, 5) : compare ? variants.slice(0, 5) : variants) {
  const folder = mkdtempSync(join(tmpdir(), "pv-tennis-"));
  for (const file of SHIPPED)
    copyFileSync(join(base, file), join(folder, file));
  let text = readFileSync(join(base, "courtModel.ts"), "utf8");
  for (const [from, to] of replacements) {
    if (!text.includes(from)) throw Error("replacement missing: " + from);
    text = text.split(from).join(to);
  }
  if (length) {
    const marker = "if (lengthModel) {";
    if (!text.includes(marker)) throw Error("Missing set model");
    text = text.replace(marker, `
      globalThis.setSample = {
        forecast, lengthModel,
        priorMedian: median(games[0].map((x, i) => x + games[1][i])),
      };
    ` + marker);
  }
  if(form){
    const line = "const features = formFeatures(g.tour, left, right, baseGap);";
    if(!text.includes(line))throw Error("Missing tennis features");
    text=text.replace(line,line+" globalThis.formSample = {features, balance:left.balance!==right.balance};");
  }
  writeFileSync(join(folder, "courtModel.ts"), text);
  writeFileSync(join(folder, "court-data.json"), JSON.stringify(bundle));
  const { profile } = await import(join(folder, "courtSources.ts"));
  const { analyze } = await import(join(folder, "courtModel.ts"));
  const line = [];
  for (const tour of length ? ["WTA"] : ["ATP", "WTA"]) {
    const results = [];
    const forecasts = [];
    let withForm = 0;
    for (const [
      j,
      [players, surface, bestOf, score, title, round, day],
    ] of read(join(cache, tour + "-holdout.json")).entries()) {
      if (!/^\d+-\d+/.test(score) || /[a-zA-Z]|\[/.test(score)) continue;
      const total = score
        .replace(/\(\d+\)/g, "")
        .match(/\d+/g)
        .reduce((a, b) => a + Number(b), 0);
      const at =
        Date.parse(
          day.slice(0, 4) + "-" + day.slice(4, 6) + "-" + day.slice(6) + "T12:00Z",
        );
      const feed = matches[tour]
        .filter((m) => {
          const age = (at - m.timestamp) / 86400000;
          return (
            age > 0 &&
            age <= 7 &&
            (m.winner === players[0] ||
              m.winner === players[1] ||
              m.loser === players[0] ||
              m.loser === players[1])
          );
        })
        .map((m, k) => ({
          id: "F" + k,
          at: m.at,
          tour,
          state: "final",
          title: m.title,
          bestOf: m.bestOf,
          sides: [
            { id: m.winner, name: m.winner, periods: m.sets.map((s) => s[0]) },
            { id: m.loser, name: m.loser, periods: m.sets.map((s) => s[1]) },
          ],
        }));
      // Pre-match tour ranks from the same season file.
      const row = matches[tour].find(
        (m) =>
          m.day === day &&
          ((m.winner === players[0] && m.loser === players[1]) ||
            (m.winner === players[1] && m.loser === players[0])),
      );
      const rankOf = (name) =>
        row ? (row.winner === name ? row.wrank : row.lrank) || undefined : undefined;
      const names = j % 2 ? [...players].reverse() : players;
      const a = analyze(
        {
          id: String(j),
          at: new Date(at).toISOString(),
          tour,
          timed: true,
          state: "scheduled",
          title: title + (round === "F" ? " Final" : ""),
          bestOf,
          sides: names.map((name) => ({ name, id: name, rank: rankOf(name) })),
        },
        feed,
        at - 1,
        ["", "Hard", "Clay", "Grass"].indexOf(surface),
        undefined,
        form ? 1 : compare || length ? 1200 : 256,
      );
      if (!a.ranges.length) {
        if(form && name==="shipped" && a.warnings.some(w=>w.startsWith("Missing serve history."))) {
          const ranks=names.map(rankOf);
          const ranked=a.wins.length===2;
          console.log(JSON.stringify({tour,day:Math.floor(at/86400000),y:j%2,
            group:ranked?"Ranks only":"No service profile",
            ...(ranked?{p:a.wins,rankGap:Math.log(ranks[1]/ranks[0])}:{})}));
        }
        // Keep the paired comparison of the point model and its totals
        // restricted to matches with a usable profile on both sides.
        continue;
      }
      if(!a.wins.length)continue;
      if (length) {
        const { forecast, lengthModel, priorMedian } = globalThis.setSample;
        if (!lengthModel) continue;
        const split = j % 2 ? "1–2" : "2–1";
        const third = (model) => model.stages[2][0] + model.stages[2][1];
        console.log(JSON.stringify({
          day: Math.floor(at / 86400000),
          conditional: forecast.scores.get(split) / a.wins[j % 2],
          before: third(forecast),
          after: third(lengthModel),
          played: Number(parseSets(score).length === 3),
          total,
          priorMedian,
          median: a.ranges[0].band[1],
        }));
        continue;
      }
      forecasts.push({ probabilities: a.wins, outcome: j % 2 });
      if (form) {
        const {features,balance}=globalThis.formSample;
        const ranks=names.map(rankOf);
        const group=!features?"Incomplete profile":Math.max(...ranks)>100?"Outside top 100":balance?"Uneven recent form":"Similar recent form";
        const key=tour+"-"+j;
        if(name==="career model") forecastsByMatch[key]={tour,day:Math.floor(at/86400000),p:a.wins,y:j%2,features,group};
        else {
          const old=forecastsByMatch[key];
          if (!old)throw Error("Unpaired match");
          console.log(JSON.stringify({...old,base:old.p,p:a.wins}));
          delete forecastsByMatch[key];
        }
      }
      if (feed.length) withForm++;
      const strengths = names.map((s, i) =>
        Math.log(
          (profile(tour, s).all[1] + 3) /
            (profile(tour, s).all[0] - profile(tour, s).all[1] + 3),
        ),
      );
      const simple = 1 / (1 + Math.exp(strengths[1 - j % 2] - strengths[j % 2]));
      results.push([
        Number(a.wins[j % 2] > 0.5),
        (1 - a.wins[j % 2]) ** 2,
        Math.abs(total - a.ranges[0].band[1]),
        (1 - simple) ** 2,
      ]);
    }
    const mean = (k) => results.reduce((a, x) => a + x[k], 0) / results.length;
    if (compare && !form) {
      console.log(name, tour);
      console.table(confidenceReport(forecasts).filter((x) => x.threshold > 0.5));
    }
    line.push(
      tour +
        " n=" + results.length +
        " form=" + withForm +
        " acc=" + (mean(0) * 100).toFixed(1) +
        " brier=" + mean(1).toFixed(4) +
        " totalMAE=" + mean(2).toFixed(2) +
        " record=" + mean(3).toFixed(4),
    );
  }
  if (!form && !length) console.log(name.padEnd(14), line.join("  |  "));
  rmSync(folder, { force: true, recursive: true });
}
rmSync(base, { force: true, recursive: true });
if (Object.keys(forecastsByMatch).length)throw Error("Incomplete tennis comparison");
