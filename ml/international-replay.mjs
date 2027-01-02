// Pipe one --predictions replay into this adapter. Exact UTC day and ordered
// teams only. Unmatched games and missing ratings stay in the denominator.
import { readFileSync } from "node:fs";
import { openingResult } from "../packages/model/quotes.ts";
import { matchResult } from "../packages/model/priceModel.ts";
import { DAY } from "../packages/model/fit.ts";

const [league, path] = process.argv.slice(2);
if (!["CLUB", "INT"].includes(league) || !path)
  throw Error("Supply CLUB or INT and the international_openings.py export");
const key = (day, home, away) => JSON.stringify([day, home, away]);
const prices = new Map();
for (const [pool, day, home, away, lines] of JSON.parse(
  readFileSync(path, "utf8"),
)) {
  if (league !== pool) continue;
  const id = key(day, home, away);
  if (prices.has(id)) throw Error("Duplicate opening " + id);
  prices.set(
    id,
    openingResult(
      lines.map(([id, h, d, a]) => ({
        provider: { id },
        moneyline: {
          home: { open: { odds: h } },
          draw: { open: { odds: d } },
          away: { open: { odds: a } },
        },
      })),
    ),
  );
}
let matched = 0;
const seen = new Set();
const rows = JSON.parse(readFileSync(0, "utf8")).map((row) => {
  if (!row.p) return row;
  const { day, home, away, neutral } = row;
  const id = key(day, home, away);
  if (!home || !away || seen.has(id))
    throw Error("Missing or duplicate fixture " + id);
  seen.add(id);
  const kickoff = day * DAY;
  const game = {
    league,
    home,
    away,
    neutral,
    at: new Date(kickoff).toISOString(),
    openingResult: prices.get(id),
  };
  // Archive has the opening line, not a local refresh timestamp. Simulate
  // a fresh pre-kickoff lookup, independently of live provider availability.
  const { result, price } = matchResult(game, row.p, kickoff - 1, kickoff - 1);
  if (!price) return row;
  matched++;
  return { ...row, team: row.p, price, p: result };
});
if (!matched) throw Error("No usable openings for " + league);
console.error(league, matched, "openings for", rows.length, "fixtures");
console.log(JSON.stringify(rows));
