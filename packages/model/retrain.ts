import { csvRows, fit, DAY, windowStart, type Row } from "./fit.ts";
import { markets, forecast, type League } from "./index.ts";
import { attach } from "./specialists.ts";
export type Results = Record<string, Row[]>;
export function due(last: number, now: number) {
  return now - last >= 7 * DAY;
}
export function mergeRows(old: Row[], incoming: Row[], day: number) {
  const rows = new Map<string, Row>();
  for (const r of [...old, ...incoming])
    if (r[0] < day && r[0] >= windowStart(day))
      rows.set(JSON.stringify(r.slice(0, 3)), r);
  return [...rows.values()].sort((a, b) => a[0] - b[0]);
}
// Hold out four weeks, including all matches on each cutoff day.
export function retrain(rows: Row[], cut: number, name: string) {
  const league = fit(rows, cut, name),
    before = fit(rows, cut - 28, name);
  let n = 0,
    hits = 0,
    loss = 0,
    brier = 0;
  for (const [d, h, a, x, y, , , , , neutral] of rows) {
    if (d < cut - 28 || d >= cut) continue;
    before.teams[h] ??= [0, 0];
    before.teams[a] ??= [0, 0];
    const raw = forecast(before, h, a);
    const shift = (before.base[0] - before.base[1]) / 2;
    const m = neutral
      ? markets(raw.home * Math.exp(-shift), raw.away * Math.exp(shift))
      : raw;
    const answer = x > y ? 0 : x === y ? 1 : 2;
    hits += Number(m.result.indexOf(Math.max(...m.result)) === answer);
    loss -= Math.log(Math.max(1e-12, m.result[answer]));
    brier += (m.goals[2] - Number(x + y > 2)) ** 2;
    n++;
  }
  return { league, n, hits, loss, brier };
}
export function validate(league: League) {
  if (
    league.count < 100 ||
    Object.keys(league.teams).length < 10 ||
    [...league.base, ...Object.values(league.teams).flat()].some(
      (n) => !Number.isFinite(n) || Math.abs(n) > 3,
    )
  )
    throw Error("Invalid fit: " + league.name);
}

export type Run = {
  time: number;
  mode: string;
  count: number;
  n: number;
  accuracy: number;
  loss: number;
  brier: number;
  note: string;
  failed?: boolean;
};
export type ScoreGame = {
  league: string;
  home: string;
  away: string;
  at: string;
  score?: number[];
  neutral?: boolean;
};
// One shared retraining pass for both clients. Result downloads are optional:
// stored rows and scoreboard results still move the ratings when the provider
// is unreachable. Ratings stay in place until the whole pass succeeds.
export async function retrainPools(
  leagues: Record<string, League>,
  results: Results,
  games: ScoreGame[],
  mode: string,
  codes: string[],
  getText: (url: string) => Promise<string>,
  lastDownload: number,
  now = Date.now(),
  progress: (message: string) => void = () => {},
): Promise<{
  leagues: Record<string, League>;
  results: Results;
  run: Run;
  downloaded: boolean;
}> {
  const yieldTick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const cut = Math.floor(now / DAY);
  try {
    const merged: Results = { ...results };
    const year =
      new Date(now).getUTCFullYear() -
      (new Date(now).getUTCMonth() < 6 ? 1 : 0);
    const season = String(year).slice(-2) + String(year + 1).slice(-2);
    const download = now - lastDownload > 3600000;
    let cached = 0;
    if (download) {
      for (let i = 0; i < codes.length; i += 4) {
        await Promise.all(
          codes.slice(i, i + 4).map(async (code) => {
            try {
              const rows = csvRows(
                await getText(
                  "https://www.football-data.co.uk/mmz4281/" +
                    season +
                    "/" +
                    code +
                    ".csv",
                ),
                code,
              );
              if (!rows.length) throw Error("Empty league");
              merged[code] = mergeRows(merged[code] ?? [], rows, cut);
            } catch {
              cached++;
            }
          }),
        );
        progress(
          "Checking results " +
            Math.min(i + 4, codes.length) +
            "/" +
            codes.length,
        );
        await yieldTick();
      }
    }
    for (const game of games) {
      if (!game.score || !merged[game.league]) continue;
      const row: Row = [
        Math.floor(Date.parse(game.at) / DAY),
        game.home,
        game.away,
        game.score[0],
        game.score[1],
        -1,
        -1,
        -1,
        -1,
        Number(!!game.neutral),
      ];
      merged[game.league] = mergeRows(merged[game.league] ?? [], [row], cut);
    }
    const fitted: Record<string, League> = {};
    let n = 0,
      hits = 0,
      loss = 0,
      brier = 0;
    for (const [code, old] of Object.entries(leagues)) {
      progress("Fitting " + old.name);
      await yieldTick();
      const result = retrain(merged[code] ?? [], cut, old.name);
      validate(result.league);
      fitted[code] = result.league;
      attach(result.league, merged[code] ?? [], cut);
      n += result.n;
      hits += result.hits;
      loss += result.loss;
      brier += result.brier;
    }
    const run: Run = {
      time: now,
      mode,
      count: Object.values(fitted).reduce((m, l) => m + l.count, 0),
      n,
      accuracy: hits / (n || 1),
      loss: loss / (n || 1),
      brier: brier / (n || 1),
      note: [
        download
          ? cached
            ? cached + " leagues used stored results"
            : "Results refreshed"
          : "Reused recent download",
        n ? "28-day holdout" : "No recent matches",
      ]
        .filter(Boolean)
        .join(" · "),
    };
    return {
      leagues: fitted,
      results: merged,
      run,
      downloaded: download && cached < codes.length,
    };
  } catch (error) {
    return {
      leagues,
      results,
      run: {
        time: now,
        mode,
        count: 0,
        n: 0,
        accuracy: 0,
        loss: 0,
        brier: 0,
        note: String(error),
        failed: true,
      },
      downloaded: false,
    };
  }
}
