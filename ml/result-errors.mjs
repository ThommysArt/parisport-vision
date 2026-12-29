// Pipe ml/domestic-replay.mjs --predictions here. The result classifier
// sees the frozen team probabilities, date and opening three-way market.
// Match outcomes and cards are labels only.
import { readFileSync } from "node:fs";
import { combinedResult, priceForecast } from "../packages/model/priceModel.ts";
const games = JSON.parse(readFileSync(0, "utf8"));
const index = new Map();
const key = (code, d, h, a) => JSON.stringify([code, d, h, a]);
for (const code of new Set(games.map((g) => g.code))) {
  for (const season of [1920, 2021, 2122, 2223, 2324, 2425, 2526, 2627]) {
    const [header, ...lines] = readFileSync(
      "data/raw/" + season + "/" + code + ".csv",
      "utf8",
    )
      .trim()
      .split(/\r?\n/);
    const cols = header.split(",");
    for (const line of lines) {
      const fields = line.split(","),
        get = (k) => fields[cols.indexOf(k)]?.trim();
      if (!get("FTR")) continue;
      const [d, m, y] = get("Date").split("/").map(Number);
      const day = Date.UTC(y < 100 ? y + 2000 : y, m - 1, d) / 86400000;
      const id = key(code, day, get("HomeTeam"), get("AwayTeam"));
      if (index.has(id)) throw Error("Duplicate match " + id);
      const odds = ["home", "draw", "away"].map((side, i) => ({
        market: "result",
        side,
        price: Number(get("B365" + "HDA"[i])),
      }));
      index.set(id, {
        price: priceForecast(odds),
        x: +get("FTHG"),
        y: +get("FTAG"),
        cards: [get("HR"), get("AR")].map((s) => (s ? +s : NaN)),
      });
    }
  }
}
const pick = (p) => p.indexOf(Math.max(...p));
const rows = [],
  all = [];
for (const g of games) {
  const match = index.get(key(g.code, g.d, g.home, g.away));
  if (!match || match.x !== g.x || match.y !== g.y)
    throw Error("Result mismatch");
  const prior = match.price
    ? combinedResult(g.probabilities, match.price.result, g.d)
    : g.probabilities;
  const combined =
    match.price && g.surprises
      ? combinedResult(g.probabilities, match.price.result, g.d, g.surprises)
      : prior;
  all.push({ ...g, prior, combined });
  if (!match.price) continue;
  const { result, share } = match.price;
  rows.push({
    ...g,
    prior,
    share,
    result,
    combined,
    cards: match.cards,
    agree: pick(result) === g.pick,
  });
}
const fit = process.argv.includes("--fit-data");
const combinedFit = process.argv.includes("--fit-combined");
if (fit || combinedFit) {
  const end = Date.UTC(2024, 7, 1) / 86400000;
  if (rows.some((g) => g.d >= end)) throw Error("Use only development games");
  console.log(
    JSON.stringify(
      rows.map((g) =>
        combinedFit
          ? [g.d, ...g.probabilities, ...g.share, g.outcome]
          : [...g.share, g.outcome],
      ),
    ),
  );
  process.exitCode = 0;
}
function metrics(sample, field) {
  let n = sample.length,
    correct = 0,
    loss = 0,
    brier = 0,
    draws = 0,
    drawsCorrect = 0;
  if (!n) return { n };
  for (const row of sample) {
    const p = row[field];
    correct += +(pick(p) === row.outcome);
    draws += +(pick(p) === 1);
    drawsCorrect += +(pick(p) === 1 && row.outcome === 1);
    loss -= Math.log(p[row.outcome]);
    brier += p.reduce((s, v, i) => s + (v - Number(i === row.outcome)) ** 2, 0);
  }
  return {
    n,
    correct,
    accuracy: correct / n,
    draws,
    drawsCorrect,
    logLoss: loss / n,
    brier: brier / n,
  };
}
const report = (sample) => ({
  team: metrics(sample, "probabilities"),
  rawPrice: metrics(sample, "share"),
  calibratedPrice: metrics(sample, "result"),
  combined: metrics(sample, "combined"),
});
const misses = rows.filter((g) => g.pick !== g.outcome);
const reds = rows.filter((g) => g.pick !== 1 && g.cards.every(Number.isFinite));
const sentOff = reds.filter(
  (g) => g.cards[g.pick / 2] > g.cards[1 - g.pick / 2],
);
if (process.argv.includes("--fit-surprises")) {
  if (games.some((g) => g.d >= Date.UTC(2024, 7, 1) / 86400000))
    throw Error("Use only development games");
  console.log(
    JSON.stringify(
      rows
        .filter((g) => g.surprises)
        .map((g) => [
          g.d,
          ...g.prior,
          g.surprises.margin,
          g.surprises.finishing,
          g.surprises.goals,
          g.outcome,
        ]),
    ),
  );
} else if (!fit && !combinedFit && process.argv.includes("--halftime"))
  console.log(JSON.stringify(all));
else if (!fit && !combinedFit)
  console.log(
    JSON.stringify(
      {
        games: games.length,
        full: {
          team: metrics(all, "probabilities"),
          previous: metrics(all, "prior"),
          headline: metrics(all, "combined"),
        },
        fixed: all.filter(
          (g) => g.pick !== g.outcome && pick(g.combined) === g.outcome,
        ).length,
        lost: all.filter(
          (g) => g.pick === g.outcome && pick(g.combined) !== g.outcome,
        ).length,
        high: metrics(
          all.filter((g) => Math.max(...g.combined) >= 0.95),
          "combined",
        ),
        matched: report(rows),
        rated: report(rows.filter((g) => g.known)),
        agree: report(rows.filter((g) => g.agree)),
        disagree: report(rows.filter((g) => !g.agree)),
        nearTie: report(
          rows.filter((g) => Math.max(...g.probabilities) < 0.45),
        ),
        price95: report(rows.filter((g) => Math.max(...g.result) >= 0.95)),
        misses: misses.length,
        drawsMissed: misses.filter((g) => g.outcome === 1).length,
        withCards: reds.length,
        pickedSideMoreReds: report(sentOff),
        expectedMisses: rows.reduce(
          (s, g) => s + 1 - Math.max(...g.probabilities),
          0,
        ),
      },
      null,
      2,
    ),
  );
