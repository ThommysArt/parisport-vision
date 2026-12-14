import snapshot from "@vision/model/snapshot.json";
import scouting from "@vision/model/scouting.json";
import press from "@vision/model/press.json";
import { fit, DAY, type Row } from "@vision/model/fit";
import type { Results } from "@vision/model/retrain";
import { attach } from "@vision/model/specialists";
import { playerPool, adjusted, type Absence } from "@vision/model/context";
import { worldNames } from "@vision/model/international";
import type { Context, EventGame } from "@vision/model/feeds";
import type { Fixture, League, Player } from "@vision/model";
import type { Pack } from "@vision/model/review";

export type Forecast = ReturnType<typeof adjusted>;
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
};

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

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

  progress("Fitting international pools");
  await tick();
  const initial = Date.parse(snapshot.asOf);
  const leagues: Record<string, League> = { ...snapshot.leagues };
  for (const [code, name] of Object.entries(worldNames)) {
    leagues[code] = fit(archive[code] as Row[], initial / DAY, name);
    await tick();
  }

  progress("Training form specialists");
  await tick();
  const cut = Math.floor(initial / DAY);
  for (const [code, model] of Object.entries(leagues)) {
    attach(model, archive[code] as Row[], cut);
    progress("Trained " + model.name);
    await tick();
  }

  return {
    asOf: snapshot.asOf,
    leagues,
    context,
    players: playerPool(pack, snapshot.players),
    metrics: snapshot.metrics,
    trainingRows: Object.values(archive).reduce(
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
    results: archive,
  };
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
