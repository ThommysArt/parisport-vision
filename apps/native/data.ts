import { useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import * as Task from "expo-task-manager";
import * as Background from "expo-background-task";
import press from "@vision/model/press.json";
import { news, newsSlugs } from "@vision/model/news";
import snapshot from "@vision/model/snapshot.json";
import ids from "@vision/model/team-ids.json";
import { type Player, type League } from "@vision/model";
import competitions from "@vision/model/competitions.json";
import clubs from "@vision/model/club-ids.json";
import {
  teamSheet,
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
import { completedSheets, type Recent } from "@vision/model/recent";
import { conditions, weatherURL } from "@vision/model/conditions";
import { read, write, remove, usage } from "./storage";
import scouting from "@vision/model/scouting.json";
import { worldNames } from "@vision/model/international";
import { fit, type Row } from "@vision/model/fit";
import { attach } from "@vision/model/specialists";
import type { Pack } from "@vision/model/review";
export const pack: Pack = JSON.parse(scouting.pack);

export const { metrics, asOf } = snapshot;
export const players: Record<string, Player[]> = { ...snapshot.players };
for (const [team, p] of Object.entries(pack.teams)) {
  const pool = p.roster
    .filter((x) => x.games >= 3 && x.position !== "G" && x.goals + x.shots > 0)
    .map((x) => {
      const prior = x.career
        ? Math.min(0.7, (90 * x.career[1]) / Math.max(900, x.career[3]))
        : 0.1;
      return {
        name: x.name,
        apps: x.games,
        goals: x.goals,
        share: Math.min(0.6, (x.goals + prior * 8) / (x.games + 8) / 1.4),
      };
    })
    .sort((a, b) => b.share - a.share)
    .slice(0, 5);
  if (pool.length >= 2) players[team] = pool;
}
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
const archive: Results = {
  ...JSON.parse(snapshot.training),
  ...JSON.parse(snapshot.world),
};
const models: Data["leagues"] = { ...snapshot.leagues };
for (const [code, name] of Object.entries(worldNames))
  models[code] = fit(archive[code], initial / DAY, name);
function register(data: Data) {
  data.context.scouting = pack;
  for (const [code, model] of Object.entries(data.leagues))
    attach(model, data.results[code], Math.floor(data.last / DAY));
  return data;
}
const seed: Data = {
  bundled: "4-" + asOf,
  leagues: models,
  context: { ...JSON.parse(snapshot.context), press },
  results: archive,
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
      count: total(models),
      n: metrics.all.n,
      accuracy: metrics.all.model.accuracy,
      loss: metrics.all.model.logLoss,
      brier: metrics.all.model.brier,
      note: "Domestic ratings · monthly replay since Aug 2025",
    },
  ],
};
register(seed);
// Persist deltas over the immutable release pack. No second copy of the archive on web.
function persist(data: Data) {
  const results: Results = {};
  for (const [k, rows] of Object.entries(data.results))
    results[k] = rows.filter((r) => r[0] >= initial / DAY - 180);
  return write("model-v2", {
    ...data,
    results,
    context: { ...data.context, scouting: undefined },
  });
}
type Prefs = {
  courts?: import("@vision/model/courts").Library;
  mode?: "system" | "light" | "dark";
  material?: boolean;
  pinned?: Record<string, string>;
  favorites: string[];
  changes: Record<string, Absence[]>;
};
let state = {
  revision: 0,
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
export function pinEvent(id: string, label?: string) {
  const pinned = { ...state.prefs.pinned };
  if (label) pinned[id] = label;
  else delete pinned[id];
  preferences({ pinned });
}
let boot: Promise<void> | undefined;
function hydrate() {
  return (boot ??= Promise.all([
    read<Data>("model-v2"),
    read<Prefs>("prefs-v2"),
  ]).then(([saved, prefs]) => {
    const data =
      saved?.bundled === seed.bundled
        ? { ...saved, audit: saved.audit ?? [] }
        : saved
          ? {
              ...seed,
              audit: saved.audit ?? [],
              runs: [...seed.runs, ...saved.runs].slice(0, 60),
            }
          : seed;
    if (saved?.bundled === seed.bundled) {
      for (const k in archive)
        data.results[k] = mergeRows(
          archive[k],
          saved.results[k] ?? [],
          Math.floor(Date.now() / DAY) + 1,
        );
      register(data);
    }
    // Restore embedded prices when the saved schedule still matches this release.
    if (saved?.bundled === seed.bundled) {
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
  const previous = new Map(data.context.games.map((g) => [g.id, g]));
  const unique = new Map(
    games.map((g) => {
      const prior = previous.get(g.id);
      return [
        g.id,
        prior?.at === g.at && prior.lineups
          ? { ...g, lineups: prior.lineups }
          : g,
      ];
    }),
  );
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
    const codes = Object.keys(snapshot.leagues);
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
      const reports = new Map(
        (context.press ?? [])
          .filter((r) => now - Date.parse(r.published) < 14 * DAY)
          .map((r) => [r.id, r]),
      );
      await batches(Object.values(newsSlugs), async (slug) => {
        try {
          const articles = news(
            JSON.parse(
              await get(
                "https://site.api.espn.com/apis/site/v2/sports/soccer/" +
                  slug +
                  "/news?limit=50",
              ),
            ),
            now,
          );
          for (const r of articles)
            if (!reports.has(r.id)) reports.set(r.id, r);
        } catch {
          /* Retain dated headlines until expiry. */
        }
      });
      context.press = [...reports.values()];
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
    for (const code of Object.keys(leagues)) {
      if (worldNames[code]) {
        const rows: Row[] = context.games
          .filter((g) => g.league === code && g.score)
          .map((g) => [
            Math.floor(Date.parse(g.at) / DAY),
            g.home,
            g.away,
            g.score![0],
            g.score![1],
            -1,
            -1,
            -1,
            -1,
            Number(g.neutral),
          ]);
        results[code] = mergeRows(old.results[code], rows, cut);
      }
      update({ status: "Fitting " + leagues[code].name });
      await new Promise((resolve) => setTimeout(resolve, 10));
      const result = retrain(results[code], cut, leagues[code].name);
      validate(result.league);
      leagues[code] = result.league;
      attach(result.league, results[code], cut);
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
    await persist(data);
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
    await persist(data);
    return false;
  }
}
export async function refreshScouting(id: string) {
  const revision = state.revision;
  const { games, updates } = state.data.context;
  const match = games.find((g) => g.id === id);
  if (!match || Date.parse(match.at) <= Date.now()) return;
  const requests = games
    .filter(
      (g) =>
        g.score &&
        g.at.slice(0, 10) >= asOf &&
        Date.parse(g.at) < Date.now() &&
        [match.home, match.away].some(
          (team) =>
            [g.home, g.away].includes(team) &&
            !updates?.[team]?.some((s) => s.at === g.at),
        ),
    )
    .slice(-6);
  if (!requests.length) return;
  const fresh: Recent = {};
  await batches(requests, async (g) => {
    try {
      const data = completedSheets(
        JSON.parse(await get(api + "summary?event=" + g.id)),
        g,
      );
      for (const [team, sheet] of Object.entries(data))
        (fresh[team] ??= []).push(sheet);
    } catch {
      /* Keep earlier samples when the provider is unavailable. */
    }
  });
  if (!Object.keys(fresh).length || job || revision !== state.revision) return;
  await lock(async () => {
    const old = state.data;
    const merged: Recent = { ...old.context.updates };
    for (const [team, rows] of Object.entries(fresh)) {
      const byTime = new Map(
        [...(merged[team] ?? []), ...rows].map((s) => [s.at, s]),
      );
      merged[team] = [...byTime.values()]
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(-8);
    }
    for (const team in merged)
      if (Date.now() - Date.parse(merged[team].at(-1)!.at) > 42 * DAY)
        delete merged[team];
    const data = { ...old, context: { ...old.context, updates: merged } };
    await persist(data);
    update({ data });
    return true;
  });
}
export async function fetchWeather(id: string) {
  const revision = state.revision;
  const g = state.data.context.games.find((f) => f.id === id);
  if (
    !g ||
    Date.parse(g.at) < Date.now() ||
    Date.parse(g.at) - Date.now() > 6 * DAY ||
    (g.weather && Date.now() - g.weather.at < 3 * 3600000)
  )
    return;
  const url = weatherURL(g);
  if (!url) return;
  try {
    const weather = conditions(JSON.parse(await get(url)), g);
    if (!weather || revision !== state.revision || job) return;
    const data = state.data;
    const games = data.context.games.map((f) =>
      f.id === id && g.at === f.at
        ? { ...f, weather: { ...weather, at: Date.now() } }
        : f,
    );
    update({ data: { ...data, context: { ...data.context, games } } });
  } catch {
    /* Weather is optional. No imputed conditions. */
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
    await persist(data);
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
      await persist(data);
      update({
        data,
        warning: missed ? "Some dates could not be refreshed." : "",
      });
      return true;
    });
  const data = withForecasts(old);
  if (data !== old)
    return lock(async () => {
      await persist(data);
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
const sheetChecks = new Map<string, number>();
export function start() {
  const checkSheets = async () => {
    if (!state.ready || job || AppState.currentState === "background") return;
    const now = Date.now();
    const due = state.data.context.games.filter(
      (g) =>
        !g.score &&
        !g.lineups &&
        Date.parse(g.at) > now &&
        Date.parse(g.at) - now <= 90 * 60000 &&
        now - (sheetChecks.get(g.id) ?? 0) > 5 * 60000,
    );
    if (!due.length) return;
    const revision = state.revision;
    const sheets = new Map<string, string[][]>();
    await batches(due, async (g) => {
      sheetChecks.set(g.id, now);
      try {
        const sheet = teamSheet(
          JSON.parse(await get(api + "summary?event=" + g.id)),
          g,
          Date.now(),
        );
        if (sheet) sheets.set(g.id, sheet);
      } catch {
        /* Missing sheets leave the projected lineup in place. */
      }
    });
    if (!sheets.size || revision !== state.revision || job) return;
    await lock(async () => {
      const data = state.data;
      const games = data.context.games.map((g) =>
        sheets.has(g.id) && due.some((d) => d.id === g.id && d.at === g.at)
          ? { ...g, lineups: sheets.get(g.id) }
          : g,
      );
      const next = withForecasts({
        ...data,
        context: { ...data.context, games },
      });
      await persist(next);
      update({ data: next });
      return true;
    });
  };
  const sheetTimer = setInterval(() => void checkSheets(), 60000);
  const resume = () => {
    automatic()
      .then(checkSheets)
      .catch(() => update({ warning: "Could not refresh data." }));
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
    clearInterval(sheetTimer);
  };
}

export async function storageUsage() {
  return Promise.all(["model-v2", "prefs-v2"].map(usage));
}
export type Cleanup = "cache" | "history" | "scenarios" | "all";
export async function clean(kind: Cleanup) {
  if (job || !state.ready) return false;
  return lock(async () => {
    update({ status: "Cleaning local data", warning: "" });
    const old = state.data;
    const prefs =
      kind === "all"
        ? { favorites: [], changes: {} }
        : kind === "scenarios"
          ? { ...state.prefs, changes: {} }
          : state.prefs;
    const data =
      kind === "all"
        ? seed
        : kind === "cache"
          ? { ...seed, runs: old.runs, audit: old.audit }
          : kind === "history"
            ? { ...old, audit: [], runs: seed.runs }
            : old;
    if (kind === "all" || kind === "cache" || kind === "history") {
      if (kind === "all") await remove("model-v2");
      else {
        await persist(data);
        if (Platform.OS !== "web") await persist(data);
      }
    }
    if (kind === "all") await remove("prefs-v2");
    if (kind === "scenarios") {
      await write("prefs-v2", prefs);
      if (Platform.OS !== "web") await write("prefs-v2", prefs);
    }
    sheetChecks.clear();
    update({ data, prefs, revision: state.revision + 1 });
    return true;
  });
}
