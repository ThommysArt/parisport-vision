import snapshot from "@vision/model/snapshot.json";
import scouting from "@vision/model/scouting.json";
import press from "@vision/model/press.json";
import { fit, DAY, type Row } from "@vision/model/fit";
import {
  retrain,
  retrainPools,
  mergeRows,
  validate,
  type Results,
  type Run,
} from "@vision/model/retrain";
import { attach } from "@vision/model/specialists";
import { playerPool, adjusted, type Absence } from "@vision/model/context";
import { worldNames } from "@vision/model/international";
import type { Context, EventGame } from "@vision/model/feeds";
import type { Fixture, League, Player } from "@vision/model";
import type { Pack } from "@vision/model/review";

export type Forecast = ReturnType<typeof adjusted>;
export type { Run };
export type StoredModel = {
  bundled: string;
  results: Results;
  runs: Run[];
  last: number;
  lastDownload: number;
};
export type ModelData = {
  asOf: string;
  leagues: Record<string, League>;
  context: Context;
  players: Record<string, Player[]>;
  metrics: typeof snapshot.metrics;
  trainingRows: number;
  checked: Record<string, number>;
  pack: Pack;
  results: Results;
  runs: Run[];
  last: number;
  lastDownload: number;
};

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const bundledId = "web-1-" + snapshot.asOf;
const MODEL_KEY = "pv-model";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// Persist only rows a release could not already contain, so the archive stays
// small enough for browser storage.
function delta(results: Results, initial: number): Results {
  const kept: Results = {};
  for (const [code, rows] of Object.entries(results))
    kept[code] = rows.filter((r) => r[0] >= initial / DAY - 180);
  return kept;
}

export function loadStoredModel(): StoredModel | undefined {
  try {
    const saved = JSON.parse(
      localStorage.getItem(MODEL_KEY) ?? "null",
    ) as StoredModel | null;
    return saved?.bundled === bundledId ? saved : undefined;
  } catch {
    return undefined;
  }
}

function saveStoredModel(data: ModelData) {
  try {
    const saved: StoredModel = {
      bundled: bundledId,
      results: delta(data.results, Date.parse(snapshot.asOf)),
      runs: data.runs,
      last: data.last,
      lastDownload: data.lastDownload,
    };
    localStorage.setItem(MODEL_KEY, JSON.stringify(saved));
  } catch {
    /* Private browsing or a full quota keeps retraining in memory only. */
  }
}

export function clearStoredModel() {
  try {
    localStorage.removeItem(MODEL_KEY);
  } catch {
    /* Nothing to clear. */
  }
}

export async function loadModel(
  progress: (message: string) => void = () => {},
): Promise<ModelData> {
  progress("Reading the release pack");
  await tick();
  const archive = {
    ...JSON.parse(snapshot.training),
    ...JSON.parse(snapshot.world),
  } as Results;
  const context = JSON.parse(snapshot.context) as Context;
  const pack = JSON.parse(scouting.pack) as Pack;
  context.press = press;
  context.scouting = pack;

  const stored = loadStoredModel();
  const results: Results = { ...archive };
  if (stored)
    for (const [code, rows] of Object.entries(stored.results))
      results[code] = mergeRows(
        archive[code] ?? [],
        rows,
        Math.floor(Date.now() / DAY) + 1,
      );

  progress("Fitting international pools");
  await tick();
  const initial = Date.parse(snapshot.asOf);
  // Rebuild with the same cutoff used by the last successful local run.
  // Restoring only the rows but fitting at the release date dropped all updates.
  const last = stored?.last ?? initial;
  const cut = Math.floor(last / DAY);
  const leagues: Record<string, League> = { ...snapshot.leagues };
  for (const [code, name] of Object.entries(worldNames)) {
    leagues[code] = fit(results[code] as Row[], cut, name);
    await tick();
  }
  if (stored) {
    progress("Refitting with your trained ratings");
    for (const [code, model] of Object.entries(leagues)) {
      if (code === "INT" || code === "CLUB") continue;
      try {
        const refit = retrain(results[code] as Row[], cut, model.name);
        validate(refit.league);
        leagues[code] = refit.league;
      } catch {
        leagues[code] = fit(results[code] as Row[], cut, model.name);
      }
      await tick();
    }
  }

  progress("Training form specialists");
  await tick();
  for (const [code, model] of Object.entries(leagues)) {
    attach(model, results[code] as Row[], cut, results);
    progress("Trained " + model.name);
    await tick();
  }

  return {
    asOf: snapshot.asOf,
    leagues,
    context,
    players: playerPool(pack, snapshot.players),
    metrics: snapshot.metrics,
    trainingRows: Object.values(results).reduce(
      (n, rows) => n + rows.length,
      0,
    ),
    checked: Object.fromEntries(
      Array.from({ length: 35 }, (_, i) => [
        iso(initial + (i - 14) * DAY),
        initial,
      ]),
    ),
    pack,
    results,
    runs: stored?.runs ?? [],
    last,
    lastDownload: stored?.lastDownload ?? 0,
  };
}

// One retraining pass through the shared implementation. Downloads are
// optional: stored rows and scoreboard results still move the ratings when a
// provider is unreachable.
export async function retrainLocally(
  data: ModelData,
  mode: string,
  codes: string[],
  getText: (url: string) => Promise<string>,
  progress: (message: string) => void = () => {},
): Promise<boolean> {
  const now = Date.now();
  const { leagues, results, run, downloaded } = await retrainPools(
    data.leagues,
    data.results,
    data.context.games,
    mode,
    codes,
    getText,
    data.lastDownload,
    now,
    progress,
  );
  data.leagues = leagues;
  data.results = results;
  data.runs = [run, ...data.runs].slice(0, 60);
  if (!run.failed) {
    data.last = now;
    if (downloaded) data.lastDownload = now;
    saveStoredModel(data);
  }
  return !run.failed;
}

export function forecastGame(
  data: ModelData,
  game: EventGame,
  changes: Absence[] = [],
  now = Date.now(),
): Forecast {
  const model = data.leagues[game.league];
  if (!model?.teams[game.home] || !model.teams[game.away])
    throw Error("This fixture is outside the model's coverage");
  return adjusted(model, game, data.context, data.players, changes, now);
}

export function forecastMatchup(
  data: ModelData,
  league: string,
  home: string,
  away: string,
  neutral = false,
  now = Date.now(),
  changes: Absence[] = [],
): Forecast {
  const model = data.leagues[league];
  if (!model?.teams[home] || !model.teams[away] || home === away)
    throw Error("Select two distinct teams covered by this competition");
  const match: Fixture = {
    league,
    home,
    away,
    neutral,
    at: new Date(now).toISOString(),
  };
  return adjusted(model, match, data.context, data.players, changes, now);
}
