import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import * as Task from "expo-task-manager";
import * as Background from "expo-background-task";
import snapshot from "@vision/model/snapshot.json";
import ids from "@vision/model/team-ids.json";
import { type Player, type League } from "@vision/model";
import competitions from "@vision/model/competitions.json";
import clubs from "@vision/model/club-ids.json";
import {
  availability,
  api,
  scoreboard,
  squadNews,
  type Context,
} from "@vision/model/feeds";
import { DAY, csvRows } from "@vision/model/fit";
import {
  retrain,
  mergeRows,
  due,
  validate,
  type Results,
} from "@vision/model/retrain";
import { track, type RecordEntry } from "@vision/model/audit";
import type { Absence } from "@vision/model/context";
import { read, write } from "./storage";

export const { metrics, asOf } = snapshot;
export const players: Record<string, Player[]> = snapshot.players;
export const time = (at: string) =>
  new Date(at).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
export const day = (at: string) =>
  new Date(at).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
export const pct = (n: number) =>
  n < 0.005 ? "<1%" : n > 0.995 ? ">99%" : Math.round(n * 100) + "%";
export const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const localDay = (date: Date) =>
  iso(date.getTime() - date.getTimezoneOffset() * 60000);
type Run = {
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
type Data = {
  bundled: string;
  leagues: Record<string, League>;
  context: Context;
  results: Results;
  runs: Run[];
  audit: RecordEntry[];
  last: number;
  checked: Record<string, number>;
  lastDownload: number;
};
const initial = Date.parse(asOf);
const total = (models: Data["leagues"]) =>
  Object.values(models).reduce((n, m) => n + m.count, 0);
const seed: Data = {
  bundled: asOf,
  leagues: snapshot.leagues,
  context: JSON.parse(snapshot.context),
  results: JSON.parse(snapshot.training),
  last: initial,
  audit: [],
  checked: Object.fromEntries(
    Array.from({ length: 35 }, (_, i) => [
      iso(initial + (i - 14) * DAY),
      initial,
    ]),
  ),
  lastDownload: 0,
  runs: [
    {
      time: initial,
      mode: "Bundled model",
      count: total(snapshot.leagues),
      n: metrics.all.n,
      accuracy: metrics.all.model.accuracy,
      loss: metrics.all.model.logLoss,
      brier: metrics.all.model.brier,
      note: "Monthly backtest · Aug 2025 onward",
    },
  ],
};
type Prefs = { favorites: string[]; changes: Record<string, Absence[]> };
let state = {
  data: seed,
  prefs: { favorites: [], changes: {} } as Prefs,
  status: "",
  warning: "",
  background: false,
  ready: false,
};
const listeners = new Set<() => void>();
function update(next: Partial<typeof state>) {
  state = { ...state, ...next };
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
export function useVision() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => state,
  );
}
export function preferences(p: Partial<Prefs>) {
  const prefs = { ...state.prefs, ...p };
  update({ prefs });
  write("prefs-v2", prefs).catch(() =>
    update({ warning: "Could not save your settings." }),
  );
}
let boot: Promise<void> | undefined;
function hydrate() {
  return (boot ??= Promise.all([
    read<Data>("model-v2"),
    read<Prefs>("prefs-v2"),
  ]).then(([saved, prefs]) => {
    const data =
      saved?.bundled === asOf
        ? { ...saved, audit: saved.audit ?? [] }
        : saved
          ? {
              ...seed,
              audit: saved.audit ?? [],
              runs: [...seed.runs, ...saved.runs].slice(0, 60),
            }
          : seed;
    // 0.2.0 persisted this same snapshot without the embedded prices.
    if (saved?.bundled === asOf) {
      const byId = new Map(seed.context.games.map((g) => [g.id, g]));
      data.context = {
        ...data.context,
        games: data.context.games.map((g) => {
          const bundled = byId.get(g.id);
          return !g.quotes &&
            bundled?.at === g.at &&
            data.checked[g.at.slice(0, 10)] === initial
            ? { ...g, quotes: bundled.quotes }
            : g;
        }),
      };
    }
    update({ data, prefs: prefs ?? state.prefs, ready: true });
  }));
}
export async function get(url: string) {
  const ctrl = new AbortController(),
    timer = setTimeout(() => ctrl.abort(), 17000);
  try {
    const response = await fetch(url, { signal: ctrl.signal });
    if (!response.ok) throw Error("Feed error " + response.status);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}
async function batches<T>(items: T[], run: (v: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += 3)
    await Promise.all(items.slice(i, i + 3).map(run));
}
const taskName = "vision-weekly-v2";
let job: Promise<boolean> | undefined;
function lock(work: () => Promise<boolean>) {
  if (!job)
    job = work()
      .catch((err) => {
        update({ warning: String(err) });
        return false;
      })
      .finally(() => {
        job = undefined;
        update({ status: "" });
      });
  return job;
}
async function schedule(
  data: Data,
  now: number,
  train: boolean,
  prices = false,
) {
  const start = Date.parse(iso(now));
  const checked: Record<string, number> = {};
  const days = Array.from({ length: 35 }, (_, i) =>
    iso(start + (i - 14) * DAY),
  );
  const keep = new Set(days);
  const games = data.context.games.filter((g) => keep.has(g.at.slice(0, 10)));
  const need = days.filter((d) => {
    const age = now - (checked[d] = data.checked[d] || 0);
    if (prices)
      return (
        Date.parse(d) >= start &&
        age >= 15 * 60000 &&
        games.some(
          (g) =>
            g.at.startsWith(d) &&
            Date.parse(g.at) > now &&
            data.leagues[g.league] &&
            (g.quotes?.length || Date.parse(d) < start + 7 * DAY),
        )
      );
    if (Date.parse(d) < start)
      return (
        (train || Date.parse(d) === start - DAY) &&
        checked[d] < Date.parse(d) + DAY
      );
    return (
      !checked[d] ||
      age > (Date.parse(d) < start + 2 * DAY ? 1 : train ? 3 : 6) * DAY
    );
  });
  let missed = 0;
  await batches(need, async (d) => {
    try {
      const fresh = scoreboard(
        JSON.parse(
          await get(
            api + "scoreboard?dates=" + d.replaceAll("-", "") + "&limit=1000",
          ),
        ),
        ids,
      );
      for (let i = games.length - 1; i >= 0; i--)
        if (games[i].at.startsWith(d)) games.splice(i, 1);
      games.push(...fresh);
      checked[d] = now;
    } catch {
      missed++;
    }
  });
  const unique = new Map(games.map((g) => [g.id, g]));
  return {
    checked,
    missed,
    context: {
      ...data.context,
      games: [...unique.values()].sort((a, b) => a.at.localeCompare(b.at)),
    },
  };
}
function withForecasts(data: Data) {
  const now = Date.now();
  if (now < initial) return data;
  const audit = track(data.audit, data.context, data.leagues, players, now);
  return audit === data.audit ? data : { ...data, audit };
}
async function training(mode: string) {
  const now = Date.now(),
    cut = Math.floor(now / DAY),
    old = state.data;
  update({ status: "Checking results", warning: "" });
  try {
    const results = { ...old.results },
      leagues = { ...old.leagues };
    const year =
      new Date(now).getUTCFullYear() -
      (new Date(now).getUTCMonth() < 6 ? 1 : 0);
    const season = String(year).slice(-2) + String(year + 1).slice(-2);
    let cached = 0,
      newsMissing = false;
    const codes = Object.keys(leagues);
    const download = now - old.lastDownload > 3600000;
    if (download)
      await batches(codes, async (code) => {
        try {
          const incoming = csvRows(
            await get(
              "https://www.football-data.co.uk/mmz4281/" +
                season +
                "/" +
                code +
                ".csv",
            ),
            code,
          );
          if (!incoming.length) throw Error("Empty league");
          results[code] = mergeRows(old.results[code], incoming, cut);
        } catch {
          cached++;
        }
      });
    update({ status: "Updating fixtures and squads" });
    const { checked, context, missed } = await schedule(old, now, true);
    if (download) {
      const squads = { ...context.squads };
      try {
        const fpl = squadNews(
          JSON.parse(
            await get(
              "https://fantasy.premierleague.com/api/bootstrap-static/",
            ),
          ),
        );
        for (const team of Object.keys(squads))
          if (!squads[team][0]?.date) delete squads[team];
        Object.assign(squads, fpl);
        context.newsDate = iso(now);
      } catch {
        newsMissing = true;
      }
      await batches(
        Object.entries(competitions),
        async ([code, [slug, league]]) => {
          try {
            const fresh: Context["squads"] = {};
            for (const page of ["sperrenausfaelle", "verletztespieler"]) {
              const reports = availability(
                await get(
                  "https://www.transfermarkt.com/" +
                    slug +
                    "/" +
                    page +
                    "/wettbewerb/" +
                    league,
                ),
                clubs,
                iso(now),
              );
              for (const [team, rows] of Object.entries(reports))
                (fresh[team] ??= []).push(...rows);
            }
            for (const team in squads)
              if (
                squads[team][0]?.date &&
                leagues[code].teams[team] &&
                !Object.keys(competitions).some(
                  (k) => k !== code && leagues[k].teams[team],
                )
              )
                delete squads[team];
            Object.assign(squads, fresh);
          } catch {
            newsMissing = true;
          }
        },
      );
      context.squads = squads;
    }
    let n = 0,
      hits = 0,
      loss = 0,
      brier = 0;
    for (const code of codes) {
      update({ status: "Fitting " + leagues[code].name });
      await new Promise((resolve) => setTimeout(resolve, 10));
      const result = retrain(results[code], cut, leagues[code].name);
      validate(result.league);
      leagues[code] = result.league;
      n += result.n;
      hits += result.hits;
      loss += result.loss;
      brier += result.brier;
    }
    const note = [
      download
        ? cached
          ? cached + " leagues used cached results"
          : "Results refreshed"
        : "Reused recent download",
      newsMissing ? "Squad feed unavailable" : "",
      missed ? missed + " dates unavailable" : "",
      n ? "28-day holdout" : "No recent matches",
    ]
      .filter(Boolean)
      .join(" · ");
    const run = {
      mode,
      time: now,
      count: total(leagues),
      n,
      accuracy: hits / (n || 1),
      loss: loss / (n || 1),
      brier: brier / (n || 1),
      note,
    };
    const data = withForecasts({
      ...old,
      results,
      leagues,
      checked,
      context,
      runs: [run, ...old.runs].slice(0, 60),
      last: cached === codes.length ? old.last : now,
      lastDownload: download && cached < codes.length ? now : old.lastDownload,
    });
    await write("model-v2", data);
    update({ data, warning: cached || missed || newsMissing ? note : "" });
    return cached !== codes.length;
  } catch (error) {
    const failed = {
      ...old.runs[0],
      mode,
      time: now,
      n: 0,
      failed: true,
      note: String(error),
    };
    const data = { ...old, runs: [failed, ...old.runs].slice(0, 60) };
    update({ data, warning: "Training failed. Previous ratings retained." });
    await write("model-v2", data);
    return false;
  }
}
export function refreshPrices() {
  return lock(async () => {
    update({ status: "Refreshing prices", warning: "" });
    const old = state.data;
    const { context, checked, missed } = await schedule(
      old,
      Date.now(),
      false,
      true,
    );
    const data = withForecasts({ ...old, context, checked });
    await write("model-v2", data);
    update({
      data,
      warning: missed
        ? "Some prices could not be refreshed. Showing recent cached prices."
        : "",
    });
    return missed === 0;
  });
}
export function manual() {
  return lock(() => training("Manual"));
}
async function automatic(background = false) {
  await hydrate();
  if (job) return job;
  const now = Date.now(),
    old = state.data;
  if (due(old.last, now) && now - old.runs[0].time > 3600000)
    return lock(() => training("Weekly"));
  if (
    !background &&
    (!old.checked[iso(now + 20 * DAY)] ||
      now - (old.checked[iso(now)] || 0) > DAY)
  )
    return lock(async () => {
      update({ status: "Updating fixtures" });
      const { context, checked, missed } = await schedule(old, now, false);
      const data = withForecasts({ ...old, context, checked });
      await write("model-v2", data);
      update({
        data,
        warning: missed ? "Some dates could not be refreshed." : "",
      });
      return true;
    });
  const data = withForecasts(old);
  if (data !== old)
    return lock(async () => {
      await write("model-v2", data);
      update({ data });
      return true;
    });
  return true;
}
if (Platform.OS !== "web")
  Task.defineTask(taskName, async () =>
    (await automatic(true))
      ? Background.BackgroundTaskResult.Success
      : Background.BackgroundTaskResult.Failed,
  );
export function start() {
  const resume = () => {
    automatic().catch(() => update({ warning: "Could not refresh data." }));
  };
  resume();
  if (Platform.OS !== "web")
    Task.isAvailableAsync()
      .then(async (ok) => {
        if (!ok) return;
        if (!(await Task.isTaskRegisteredAsync(taskName)))
          await Background.registerTaskAsync(taskName, {
            minimumInterval: 24 * 60,
          });
        update({ background: true });
      })
      .catch(() => update({ background: false }));
  const sub = AppState.addEventListener("change", (s) => {
    if (s === "active") resume();
  });
  const interval = setInterval(() => {
    if (AppState.currentState === "active") resume();
  }, 3600000);
  return () => {
    sub.remove();
    clearInterval(interval);
  };
}
