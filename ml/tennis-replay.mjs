// Strength-coefficient audit for the tennis simulation. Reruns the shipped
// point-level simulation against the frozen pre-October profiles with the
// hand-set literals in courtModel.ts replaced one at a time, and scores the
// post-October holdout the same way ml/evaluate-courts.mjs does, so the
// tennis constants get the same sweep treatment as the football ridge and the
// NBA L2 penalty. Run from the repository root after generating the profiles
// with `python3 ml/courts.py`.
//
//   node ml/tennis-replay.mjs
//
// The rank, recent-form and workload terms stay at their shipped values in
// every variant: the holdout carries no tour rankings and no prior match
// feeds, so those coefficients are unverifiable here (see
// docs/court-evaluation.md).
import {
  readFileSync,
  writeFileSync,
  mkdtempSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const cache = process.env.COURT_CACHE || ".court-cache";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));

// [name, [from, to]] pairs applied to packages/model/courtModel.ts. Each
// `from` must appear verbatim in the source or the run aborts.
const variants = [
  ["shipped", []],
  ["elo 0", [["0.000085 * (elo - 1500)", "0 * (elo - 1500)"]]],
  ["elo 0.00015", [["0.000085 * (elo - 1500)", "0.00015 * (elo - 1500)"]]],
  [
    "return 0.6",
    [["0.78 * (sides[1 - i].ret", "0.6 * (sides[1 - i].ret"]],
  ],
  [
    "return 0.9",
    [["0.78 * (sides[1 - i].ret", "0.9 * (sides[1 - i].ret"]],
  ],
  [
    "return 1.0",
    [["0.78 * (sides[1 - i].ret", "1.0 * (sides[1 - i].ret"]],
  ],
  [
    "prior 150",
    [
      ["prior * 350) / (val(2) + 350)", "prior * 150) / (val(2) + 150)"],
      ["(val(9) + (1 - base) * 350) / (val(8) + 350)", "(val(9) + (1 - base) * 150) / (val(8) + 150)"],
    ],
  ],
  [
    "prior 600",
    [
      ["prior * 350) / (val(2) + 350)", "prior * 600) / (val(2) + 600)"],
      ["(val(9) + (1 - base) * 350) / (val(8) + 350)", "(val(9) + (1 - base) * 600) / (val(8) + 600)"],
    ],
  ],
  [
    "pressure 0",
    [["(final || slam ? 0.07 : 0.025)", "(final || slam ? 0 : 0)"]],
  ],
  [
    "pressure 2x",
    [["(final || slam ? 0.07 : 0.025)", "(final || slam ? 0.14 : 0.05)"]],
  ],
  [
    "clamp 0.08",
    [["-0.038,\n      0.038,", "-0.08,\n      0.08,"]],
  ],
];

const SHIPPED = [
  "nbaFit.ts",
  "nbaFeatures.ts",
  "nba-fit.json",
  "atp-serve.json",
  "wta-serve.json",
  "courtSources.ts",
  "courtModel.ts",
  "courts.ts",
  "feedCache.ts",
  "passing.json",
  "court-evaluation.json",
];

const bundle = read("packages/model/court-data.json");
for (const t of ["ATP", "WTA"]) bundle[t] = read(join(cache, t + "-train.json"));
bundle.asOf = bundle.year + "-10-01";

const base = mkdtempSync(join(tmpdir(), "pv-tennis-base-"));
for (const file of SHIPPED)
  copyFileSync("packages/model/" + file, join(base, file));
writeFileSync(join(base, "court-data.json"), JSON.stringify(bundle));

for (const [name, replacements] of variants) {
  const folder = mkdtempSync(join(tmpdir(), "pv-tennis-"));
  for (const file of SHIPPED)
    copyFileSync(join(base, file), join(folder, file));
  let text = readFileSync(join(base, "courtModel.ts"), "utf8");
  for (const [from, to] of replacements) {
    if (!text.includes(from)) throw Error("replacement missing: " + from);
    text = text.split(from).join(to);
  }
  writeFileSync(join(folder, "courtModel.ts"), text);
  writeFileSync(join(folder, "court-data.json"), JSON.stringify(bundle));
  const { profile } = await import(join(folder, "courtSources.ts"));
  const { analyze } = await import(join(folder, "courtModel.ts"));
  const line = [];
  for (const tour of ["ATP", "WTA"]) {
    const results = [];
    function check(g, winner, total, scenario) {
      const a = analyze(
        { ...g, tour, timed: true, state: "scheduled" },
        [],
        Date.parse(g.at) - 1,
        scenario,
        undefined,
        256,
      );
      if (!a.wins.length) return;
      const strengths = g.sides.map((s, i) =>
        Math.log(
          (profile(tour, s.name).all[1] + 3) /
            (profile(tour, s.name).all[0] - profile(tour, s.name).all[1] + 3),
        ),
      );
      const simple = 1 / (1 + Math.exp(strengths[1 - winner] - strengths[winner]));
      results.push([
        Number(a.wins[winner] > 0.5),
        (1 - a.wins[winner]) ** 2,
        Math.abs(total - a.ranges[0].band[1]),
        (1 - simple) ** 2,
      ]);
    }
    for (const [
      j,
      [players, surface, bestOf, score, title, round, day],
    ] of read(join(cache, tour + "-holdout.json")).entries()) {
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
            day.slice(0, 4) + "-" + day.slice(4, 6) + "-" + day.slice(6) + "T12:00Z",
          sides: names.map((name, i) => ({ name, id: String(i) })),
          title: title + (round === "F" ? " Final" : ""),
          bestOf,
        },
        j % 2,
        total,
        ["", "Hard", "Clay", "Grass"].indexOf(surface),
      );
    }
    const mean = (k) => results.reduce((a, x) => a + x[k], 0) / results.length;
    line.push(
      tour +
        " n=" + results.length +
        " acc=" + (mean(0) * 100).toFixed(1) +
        " brier=" + mean(1).toFixed(4) +
        " totalMAE=" + mean(2).toFixed(2) +
        " record=" + mean(3).toFixed(4),
    );
  }
  console.log(name.padEnd(14), line.join("  |  "));
  rmSync(folder, { force: true, recursive: true });
}
rmSync(base, { force: true, recursive: true });
