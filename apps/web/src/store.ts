import { journalKey, recordForecasts } from "./journal";
import { clearFeeds, feedJson, useBrowserFeeds } from "@vision/model/feedCache";
import { collectSheets, mergeSheets } from "@vision/model/recent";
import { emptyLibrary, type Library } from "@vision/model/courts";
import { useSyncExternalStore } from "react";
import ids from "@vision/model/team-ids.json";
import {
  assess,
  criteria,
  eventChoices,
  rank,
  type Criteria,
  type Pick,
  withPrice,
} from "@vision/model/slip";
import {
  api,
  commentary,
  scoreboard,
  teamSheet,
  type Commentary,
  type EventGame,
} from "@vision/model/feeds";
import { conditions, weatherURL } from "@vision/model/conditions";
import { sameName, type Absence } from "@vision/model/context";
import { simulate } from "@vision/model/specialists";
import { DAY } from "@vision/model/fit";
import { due } from "@vision/model/retrain";
import { worldNames } from "@vision/model/international";
import {
  forecastGame,
  forecastMatchup,
  retrainLocally,
  type Forecast,
  type ModelData,
} from "./model";
import { isoDay, localDay } from "./util";

export type View = "matches" | "slip" | "matchup" | "history" | "settings";
export type Mode =
  "games" | "leagues" | "warnings" | "shortlist" | "saved" | "results";
export type Appearance = "system" | "light" | "dark";
export type DetailTarget =
  | { kind: "game"; game: EventGame; forecast: Forecast }
  | {
      kind: "custom";
      league: string;
      home: string;
      away: string;
      neutral: boolean;
      forecast: Forecast;
    };
export type LabParams = {
  minute: number;
  score: [number, number];
  red: number;
  pulse: number;
  pace: [number, number];
  load: number;
  depth: number;
};
export type LabState = {
  key: string;
  params: LabParams;
  result?: ReturnType<typeof simulate>;
  pending: boolean;
};
export type MatchupResult = {
  league: string;
  home: string;
  away: string;
  neutral: boolean;
};

export const state = {
  view: "matches" as View,
  mode: "games" as Mode,
  query: "",
  league: "",
  day: "",
  selected: "",
  showDetail: false,
  teamSide: 0,
  openPlayer: "",
  marketTotal: 2,
  marketHandicap: 1,
  appearance: "dark" as Appearance,
  material: true,
  courts: emptyLibrary,
  favorites: new Set<string>(),
  changes: {} as Record<string, Absence[]>,
  pinned: {} as Record<string, string>,
  custom: { league: "E0", home: "", away: "", neutral: false },
  matchup: undefined as MatchupResult | undefined,
  matchTab: 0,
  lab: undefined as LabState | undefined,
  slip: {
    min: "1.50",
    max: "2.00",
    count: 3,
    range: [] as string[],
    rangeOpen: false,
    major: false,
    built: undefined as { filter: Criteria } | undefined,
    attempted: false,
    chosen: undefined as string[] | undefined,
    edits: {} as Record<string, { label: string; input: string; at: string }>,

    swap: "",
    showSlip: false,
    limit: 40,
  },
  historyPool: "domestic" as
    "domestic" | "INT" | "CLUB" | "NBA" | "ATP" | "WTA",
  refreshing: false,
  warning: "",
  status: "",
  now: Date.now(),
};

let data: ModelData | undefined;
export function getData() {
  return data;
}
export function setData(value: ModelData | undefined) {
  data = value;
}

let version = 0;
const listeners = new Set<() => void>();
export function notify() {
  version++;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useStoreVersion() {
  return useSyncExternalStore(subscribe, () => version);
}

const forecastCache = new Map<
  string,
  { minute: number; signature: string; value: Forecast }
>();
const enriching = new Set<string>();
const liveFeeds = new Map<
  string,
  { feed?: Commentary; error: boolean; at: number }
>();
const liveFetching = new Set<string>();

export function loadPreferences() {
  try {
    const library = JSON.parse(localStorage.getItem("pv-courts") ?? "null");
    state.courts = library?.saved && library?.picks ? library : emptyLibrary;
  } catch {
    state.courts = emptyLibrary;
  }
  try {
    state.favorites = new Set(
      JSON.parse(localStorage.getItem("pv-favorites") ?? "[]") as string[],
    );
    state.changes = JSON.parse(
      localStorage.getItem("pv-changes") ?? "{}",
    ) as Record<string, Absence[]>;
    state.pinned = JSON.parse(
      localStorage.getItem("pv-pinned") ?? "{}",
    ) as Record<string, string>;
    state.appearance =
      (localStorage.getItem("pv-appearance") as Appearance) || "dark";
    state.material = localStorage.getItem("pv-material") !== "0";
  } catch {
    state.favorites = new Set();
    state.changes = {};
    state.pinned = {};
  }
}
export function savePreferences() {
  try {
    localStorage.setItem("pv-favorites", JSON.stringify([...state.favorites]));
    localStorage.setItem("pv-changes", JSON.stringify(state.changes));
    localStorage.setItem("pv-pinned", JSON.stringify(state.pinned));
    localStorage.setItem("pv-appearance", state.appearance);
    localStorage.setItem("pv-material", state.material ? "1" : "0");
  } catch {
    /* Preferences are optional in private browsing. */
  }
}
function saveChecked() {
  if (!data) return;
  try {
    localStorage.setItem(
      "pv-checked",
      JSON.stringify({
        asOf: data.asOf,
        checked: data.checked,
        quotes: Object.fromEntries(
          data.context.games
            .filter((g) => g.quotes?.length)
            .map((g) => [g.id + g.at, g.quotes]),
        ),
      }),
    );
  } catch {
    /* Checked prices are refreshable. */
  }
}
export function restoreChecked() {
  if (!data) return;
  try {
    const saved = JSON.parse(localStorage.getItem("pv-checked") ?? "null") as {
      asOf?: string;
      checked?: Record<string, number>;
      quotes?: Record<string, EventGame["quotes"]>;
    } | null;
    // A check timestamp alone must never make bundled prices look fresh.
    if (saved?.asOf === data.asOf && saved.checked && saved.quotes) {
      for (const game of data.context.games) {
        const day = game.at.slice(0, 10);
        if (
          saved.checked[day] > (data.checked[day] ?? 0) &&
          saved.checked[day] <= Date.now()
        ) {
          const prices = saved.quotes[game.id + game.at];
          game.quotes = Array.isArray(prices) ? prices : [];
        }
      }
      for (const [day, stamp] of Object.entries(saved.checked)) {
        if (stamp > (data.checked[day] ?? 0) && stamp <= Date.now())
          data.checked[day] = stamp;
      }
    }
  } catch {
    /* Keep bundled checks. */
  }
}

export function applyTheme() {
  const system = matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
  const theme = state.appearance === "system" ? system : state.appearance;
  document.documentElement.dataset.theme = theme;
  document.body.classList.toggle("material", state.material);
}
if (typeof matchMedia !== "undefined") {
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (state.appearance === "system") applyTheme();
  });
}

export function leagueName(code: string) {
  return data?.leagues[code]?.name ?? code;
}
export function competitionLabel(game: EventGame) {
  const league = data?.leagues[game.league];
  return [game.tournament, league?.name].filter(Boolean).join(" · ");
}

export function forecastForGame(game: EventGame) {
  if (!data) throw Error("Model is not ready");
  const changes = state.changes[game.id] ?? [];
  const signature = JSON.stringify(changes) + game.at;
  const minute = Math.floor(state.now / 60000);
  const key = "game:" + game.id + ":" + minute;
  const cached = forecastCache.get(key);
  if (cached?.signature === signature) return cached.value;
  const value = forecastGame(data, game, changes, state.now);
  forecastCache.set(key, { minute, signature, value });
  return value;
}
export function safeForecast(game: EventGame) {
  try {
    return forecastForGame(game);
  } catch {
    return undefined;
  }
}
export function matchupForecast(): Forecast | undefined {
  if (!data || !state.matchup) return undefined;
  const key = [
    state.matchup.league,
    state.matchup.home,
    state.matchup.away,
  ].join("|");
  try {
    return forecastMatchup(
      data,
      state.matchup.league,
      state.matchup.home,
      state.matchup.away,
      state.matchup.neutral,
      state.now,
      state.changes[key] ?? [],
    );
  } catch {
    return undefined;
  }
}

export function scheduleDays() {
  const today = localDay(new Date(state.now));
  return Array.from({ length: 21 }, (_, i) => {
    const d = new Date(today + "T00:00:00");
    d.setDate(d.getDate() + i);
    return localDay(d);
  });
}
export function resultDays() {
  const date = new Date(state.now);
  return Array.from({ length: 15 }, (_, i) => {
    const d = new Date(date);
    d.setDate(d.getDate() - i);
    return localDay(d);
  });
}
function utcDays() {
  return Array.from({ length: 21 }, (_, i) => isoDay(Date.now() + i * DAY));
}
export function eligibleGames() {
  if (!data) return [] as EventGame[];
  const days = scheduleDays();
  const start = Date.parse(days[0] + "T00:00:00");
  const end = start + 21 * DAY;
  const saved = state.mode === "saved";
  const query = state.query.trim().toLowerCase();
  const across = saved || !!query || state.mode === "leagues";
  return data.context.games
    .filter((game) => {
      const model = data!.leagues[game.league];
      if (!model?.teams[game.home] || !model.teams[game.away]) return false;
      const kick = Date.parse(game.at);
      if (state.mode === "results") {
        if (!game.score || kick < start - 14 * DAY || kick > state.now)
          return false;
      } else if (saved) {
        if (!state.favorites.has(game.id) || kick < start || kick >= end)
          return false;
      } else if (kick < start || kick >= end) return false;
      if (
        !across &&
        state.day &&
        state.day !== "all" &&
        localDay(new Date(game.at)) !== state.day
      )
        return false;
      if (state.league && game.league !== state.league) return false;
      if (
        query &&
        ![
          game.home,
          game.away,
          model.name,
          game.tournament ?? "",
          competitionLabel(game),
        ].some((part) => part.toLowerCase().includes(query))
      )
        return false;
      return true;
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}
export function forecastsFor(games: EventGame[]) {
  const map = new Map<string, Forecast | undefined>();
  for (const game of games) map.set(game.id, safeForecast(game));
  return map;
}
export function filteredGames() {
  const games = eligibleGames();
  const forecasts = forecastsFor(games);
  if (state.mode === "warnings")
    return games.filter((g) =>
      forecasts.get(g.id)?.warnings.some((w) => w.level !== "Info"),
    );
  if (state.mode === "shortlist")
    return games.filter((g) => (forecasts.get(g.id)?.risk ?? 1) < 0.4);
  return games;
}

export function slipSettings() {
  const s = state.slip;
  return criteria(s.min, s.max, s.count);
}
export function slipDays() {
  const days = scheduleDays();
  const from = days.includes(state.slip.range[0])
    ? state.slip.range[0]
    : days[0];
  const through = state.slip.range[1] >= from ? state.slip.range[1] : from;
  return { days, from, through };
}
export function slipModel() {
  if (!data) return undefined;
  const settings = slipSettings();
  const built = state.slip.built;
  const filter = built?.filter;
  const { days, from, through } = slipDays();
  const ranked = filter
    ? rank(
        {
          context: data.context,
          leagues: data.leagues,
          checked: data.checked,
        },
        data.players,
        state.changes,
        { ...filter, pinned: state.pinned },
        state.now,
      )
    : undefined;
  return { days, from, through, settings, built, filter, ranked };
}
export function slipSelection(
  ranked: ReturnType<typeof rank>,
  filter: Criteria,
) {
  const { pins } = ranked;
  const automatic = ranked.selected.map((p) => p.game.id);
  const chosen = state.slip.chosen ?? automatic;
  const top = ranked.top.map((p) => {
    const edit = state.slip.edits[p.game.id];
    if (!edit || edit.at !== p.game.at) return p;
    const market = ranked.markets
      .get(p.game.id)
      ?.find((v) => v.label === edit.label);
    if (!market) return p;
    const changed = edit.input ? withPrice(market, edit.input) : market;
    return changed && changed.price >= filter.min && changed.price <= filter.max
      ? changed
      : p;
  });
  const picks = top.filter((p) => chosen.includes(p.game.id));
  return {
    pins,
    top,
    automatic,
    chosen,
    picks,
    full: picks.length >= filter.count,
  };
}

export function setSlipDraft(picks?: Pick[]) {
  state.slip.chosen = picks?.map((p) => p.game.id);
  state.slip.edits = {};
  state.slip.swap = "";
  state.slip.showSlip = !!picks;
  notify();
}

export function buildSlip() {
  state.slip.attempted = true;
  const settings = slipSettings();
  if (settings) {
    const { from, through } = slipDays();
    state.slip.built = {
      filter: {
        ...settings,
        from: state.slip.range.length ? from : undefined,
        through: state.slip.range.length ? through : undefined,
        major: state.slip.major,
      },
    };
    state.slip.chosen = undefined;
    state.slip.edits = {};
    state.slip.swap = "";
    state.slip.showSlip = false;
    state.slip.limit = 40;
    state.now = Date.now();
  }
  notify();
}
export function slipPickDay(day: string) {
  const range = state.slip.range;
  if (range.length === 1 && range[0] <= day) {
    state.slip.range = [range[0], day];
    state.slip.rangeOpen = false;
  } else state.slip.range = [day];
  state.slip.built = undefined;
  state.slip.chosen = undefined;
  notify();
}
export function slipToday() {
  state.slip.range = [];
  state.slip.rangeOpen = false;
  state.slip.built = undefined;
  state.slip.chosen = undefined;
  notify();
}
export function slipAll() {
  const days = scheduleDays();
  state.slip.range = [days[0], days[days.length - 1]];
  state.slip.rangeOpen = false;
  state.slip.built = undefined;
  state.slip.chosen = undefined;
  notify();
}
export function slipToggleMajor() {
  state.slip.major = !state.slip.major;
  state.slip.built = undefined;
  state.slip.chosen = undefined;
  notify();
}
export function slipShowSlip(show: boolean) {
  state.slip.showSlip = show;
  state.slip.swap = "";
  notify();
}
export function slipMore() {
  state.slip.limit += 40;
  notify();
}
export function slipToggle(id: string, market?: Pick, input = "") {
  const model = slipModel();
  if (!model?.ranked || !model.filter) return;
  const { picks, full } = slipSelection(model.ranked, model.filter);
  const chosen = picks.map((p) => p.game.id);
  if (market)
    state.slip.edits[id] = { label: market.label, input, at: market.game.at };
  if (chosen.includes(id)) {
    state.slip.chosen = market ? chosen : chosen.filter((x) => x !== id);
    state.slip.swap = "";
  } else if (full) {
    state.slip.swap = state.slip.swap === id && !market ? "" : id;
  } else {
    state.slip.chosen = [...chosen, id];
    state.slip.swap = "";
  }
  notify();
}
export function slipSwap(id: string, replace: string) {
  const model = slipModel();
  if (!model?.ranked || !model.filter) return;
  const { picks } = slipSelection(model.ranked, model.filter);
  state.slip.chosen = picks.map((p) =>
    p.game.id === replace ? id : p.game.id,
  );
  state.slip.swap = "";
  notify();
}
export function selectGame(id: string) {
  state.selected = id;
  state.showDetail = true;
  window.scrollTo(0, 0);
  state.matchTab = 0;
  state.teamSide = 0;
  state.openPlayer = "";
  state.lab = undefined;
  notify();
}
export function setMode(mode: Mode) {
  state.matchTab = 0;
  state.lab = undefined;
  const wasResults = state.mode === "results";
  state.mode = mode;
  if (mode === "results") {
    state.day =
      resultDays().find((day) =>
        data?.context.games.some(
          (g) =>
            g.score &&
            localDay(new Date(g.at)) === day &&
            data?.leagues[g.league]?.teams[g.away] &&
            data?.leagues[g.league].teams[g.home],
        ),
      ) ?? "all";
  } else if (state.mode === "saved") state.day = "all";
  else if (wasResults || state.day === "all") state.day = scheduleDays()[0];
  state.league = "";
  notify();
}
export function openLeague(code: string) {
  state.league = code;
  state.mode = "games";
  state.day = "all";
  state.query = "";
  notify();
}
export function setAppearance(mode: Appearance) {
  state.appearance = mode;
  savePreferences();
  applyTheme();
  notify();
}
export function toggleMaterial() {
  state.material = !state.material;
  savePreferences();
  applyTheme();
  notify();
}
export async function clearBrowserData() {
  await clearFeeds();
  for (const key of [
    "pv-courts",
    "pv-favorites",
    "pv-changes",
    "pv-pinned",
    "pv-checked",
    "pv-appearance",
    "pv-material",
    "pv-model",
    journalKey,
  ])
    localStorage.removeItem(key);
  location.reload();
}
export function slipFilterChanged() {
  state.slip.built = undefined;
  state.slip.chosen = undefined;
  notify();
}
export function freshFor(game: EventGame) {
  return (
    !!data?.checked[game.at.slice(0, 10)] &&
    state.now - data.checked[game.at.slice(0, 10)] <= 2 * DAY
  );
}

useBrowserFeeds();
async function getJson(url: string) {
  if (url.startsWith("https://site.api.espn.com/")) return feedJson(url);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const response = await fetch(url, { signal: ctrl.signal });
    if (!response.ok) throw Error("HTTP " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}
export async function enrichGame(game: EventGame) {
  if (import.meta.env.MODE === "demo") return;
  if (!data || enriching.has(game.id)) return;
  enriching.add(game.id);
  try {
    const now = Date.now();
    const kick = Date.parse(game.at);
    let changed = false;
    if (kick > now) {
      const current = data;
      void collectSheets(current.context, game, current.asOf, now).then(
        (fresh) => {
          if (current !== data || !Object.keys(fresh).length) return;
          current.context.updates = mergeSheets(
            current.context.updates,
            fresh,
            Date.now(),
          );
          forecastCache.clear();
          notify();
        },
      );
    }
    if (
      kick > now &&
      kick - now <= 6 * DAY &&
      (!game.weather || now - game.weather.at > 3 * 3600000)
    ) {
      const url = weatherURL(game);
      if (url) {
        const weather = conditions(await getJson(url), game);
        if (weather) {
          game.weather = { ...weather, at: now };
          changed = true;
        }
      }
    }
    if (!game.lineups && kick > now && kick - now <= 90 * 60000) {
      const sheet = teamSheet(
        await getJson(api + "summary?event=" + game.id),
        game,
        now,
      );
      if (sheet) {
        game.lineups = sheet;
        changed = true;
      }
    }
    if (changed) {
      recordForecasts(data,Date.now());
      forecastCache.clear();
      notify();
    }
  } catch {
    /* Optional context stays absent when a provider fails. */
  } finally {
    enriching.delete(game.id);
  }
}
export function ensureLive(game: EventGame) {
  const now = Date.now();
  if (
    !game ||
    Date.parse(game.at) > now ||
    game.score ||
    liveFetching.has(game.id)
  )
    return;
  const cached = liveFeeds.get(game.id);
  if (cached && (cached.feed?.state === "post" || now - cached.at < 55000))
    return;
  liveFetching.add(game.id);
  getJson(api + "summary?event=" + game.id)
    .then((payload) => {
      const feed = commentary(payload);
      liveFeeds.set(game.id, { feed, error: false, at: Date.now() });
      if (state.selected === game.id) notify();
    })
    .catch(() => {
      liveFeeds.set(game.id, { error: true, at: Date.now() });
      if (state.selected === game.id) notify();
    })
    .finally(() => liveFetching.delete(game.id));
}
export function liveFeed(game: EventGame) {
  return liveFeeds.get(game.id);
}

async function getText(url: string) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const response = await fetch(url, { signal: ctrl.signal });
    if (!response.ok) throw Error("HTTP " + response.status);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

let retraining: Promise<boolean> | undefined;
export function retrainLocal(mode: string) {
  if (import.meta.env.MODE === "demo") {
    state.status = "Retraining is unavailable with fictional data.";
    notify();
    return false;
  }
  if (!data || retraining || state.refreshing) return retraining ?? false;
  retraining = (async () => {
    state.status =
      mode === "Weekly"
        ? "Scheduled retraining on latest results"
        : "Retraining on latest results";
    state.warning = "";
    notify();
    const codes = Object.keys(data!.leagues).filter(
      (code) => !worldNames[code],
    );
    const ok = await retrainLocally(data!, mode, codes, getText, (message) => {
      state.status = message;
      notify();
    });
    const run = data!.runs[0];
    state.status = "";
    state.warning = run?.failed
      ? "Training failed. Previous ratings retained."
      : ok
        ? (run?.note ?? "")
        : "";
    forecastCache.clear();
    state.now = Date.now();
    notify();
    retraining = undefined;
    return ok;
  })().catch(() => {
    retraining = undefined;
    return false;
  });
  return retraining;
}

export function maybeAutoRetrain() {
  if (!data || retraining) return;
  if (
    due(data.last, Date.now()) &&
    Date.now() - (data.runs[0]?.time ?? 0) > 3600000
  )
    void retrainLocal("Weekly");
}

export async function refreshFixtures() {
  if (import.meta.env.MODE === "demo") {
    state.status = "Demo fixtures are generated locally. Live refresh is off.";
    notify();
    return;
  }
  if (!data || state.refreshing) return;
  state.refreshing = true;
  notify();
  state.status =
    state.mode === "results"
      ? "Refreshing results"
      : "Refreshing the next 21 days of fixtures and prices";
  const days =
    state.mode === "results"
      ? Array.from({ length: 15 }, (_, i) => isoDay(Date.now() - i * DAY))
      : utcDays();
  const fresh: EventGame[] = [];
  const checkedDays: string[] = [];
  let missed = 0;
  const now = Date.now();
  for (let i = 0; i < days.length; i += 4) {
    await Promise.all(
      days.slice(i, i + 4).map(async (day) => {
        try {
          const games = scoreboard(
            await getJson(
              api +
                "scoreboard?dates=" +
                day.replaceAll("-", "") +
                "&limit=1000",
            ),
            ids,
          );
          fresh.push(...games);
          checkedDays.push(day);
        } catch {
          missed++;
        }
      }),
    );
  }
  const fetched = new Set(checkedDays);
  const byId = new Map(fresh.map((game) => [game.id + game.at, game]));
  const previous = new Map(
    data.context.games.map((game) => [game.id + game.at, game]),
  );
  const merged = data.context.games
    .filter((game) => !fetched.has(game.at.slice(0, 10)))
    .concat(fresh)
    .map((game) => {
      const prior = previous.get(game.id + game.at);
      const next = byId.get(game.id + game.at) ?? game;
      return prior?.at === next.at && prior.lineups && !next.lineups
        ? { ...next, lineups: prior.lineups }
        : next;
    });
  data.context.games = [
    ...new Map(merged.map((game) => [game.id + game.at, game])).values(),
  ].sort((a, b) => a.at.localeCompare(b.at));
  for (const day of checkedDays) data.checked[day] = now;
  saveChecked();
  recordForecasts(data,Date.now());
  forecastCache.clear();
  state.slip.built = undefined;
  state.slip.chosen = undefined;
  state.refreshing = false;
  state.now = Date.now();
  state.status = missed
    ? `Fixtures refreshed with ${missed} unavailable dates`
    : "Fixtures and prices refreshed from ESPN";
  state.warning = missed ? "Some dates were unavailable" : "";
  notify();
}
function resolveTeam(team: string) {
  const model = data?.leagues[state.custom.league];
  const needle = team.trim().toLowerCase();
  return Object.keys(model?.teams ?? {}).find(
    (name) => name.toLowerCase() === needle,
  );
}
export function runMatchup() {
  if (!data) return;
  const home = resolveTeam(state.custom.home);
  const away = resolveTeam(state.custom.away);
  if (!home || !away) {
    state.matchup = undefined;
    notify();
    state.status = "Enter two teams covered by the selected competition";
    state.warning = "Select two valid teams";
    return;
  }
  state.matchup = {
    league: state.custom.league,
    home,
    away,
    neutral: state.custom.neutral,
  };
  state.matchTab = 0;
  state.teamSide = 0;
  state.openPlayer = "";
  state.lab = undefined;
  forecastCache.clear();
  state.status = "";
  state.warning = "";
  notify();
}
export function pinEvent(id: string, label?: string) {
  const pinned = { ...state.pinned };
  if (label) pinned[id] = label;
  else delete pinned[id];
  state.pinned = pinned;
  savePreferences();
  notify();
}
export function toggleFavorite(id: string) {
  if (state.favorites.has(id)) state.favorites.delete(id);
  else state.favorites.add(id);
  savePreferences();
  notify();
}
export function removeAbsence(key: string, index: number) {
  if (state.changes[key]) {
    state.changes[key].splice(index, 1);
    if (!state.changes[key].length) delete state.changes[key];
    savePreferences();
    forecastCache.clear();
    notify();
  }
}
export function applyAbsence(key: string, absence: Absence) {
  const list = (state.changes[key] ?? []).filter(
    (c) => c.team !== absence.team || !sameName(c.name, absence.name),
  );
  state.changes[key] = [...list, absence];
  savePreferences();
  forecastCache.clear();
  notify();
}

export function labKey(target: DetailTarget) {
  return target.kind === "game"
    ? "game:" + target.game.id
    : "custom:" + [target.league, target.home, target.away].join("|");
}
export function defaultLab(): LabParams {
  return {
    minute: 0,
    score: [0, 0],
    red: 0,
    pulse: 1,
    pace: [1, 1],
    load: 1,
    depth: 0,
  };
}
export function ensureLab(target: DetailTarget) {
  const key = labKey(target);
  if (state.lab?.key === key) return;
  state.lab = { key, params: defaultLab(), pending: true };
  void runLab(target);
}
export async function runLab(target: DetailTarget) {
  const lab = state.lab;
  const key = labKey(target);
  if (!lab || lab.key !== key || !data) return;
  const r = target.forecast;
  const p = lab.params;
  const counts = [2000, 10000, 50000, 100000];
  const n = counts[p.depth];
  const rates: [number, number] = [
    r.m.home * [0.75, 1, 1.25][p.pace[0]],
    r.m.away * [0.75, 1, 1.25][p.pace[1]],
  ];
  const fatigue =
    p.load === 1 ? r.fatigue : p.load === 0 ? [0, 0] : [0.22, 0.22];
  const dismissals: [number, number] = [
    Number(p.red === 1),
    Number(p.red === 2),
  ];
  const pulse = 1 - p.pulse;
  let total: ReturnType<typeof simulate> | undefined;
  for (let i = 0; i < n / 2000; i++) {
    if (state.lab !== lab) return;
    const batch = simulate(
      rates,
      2000,
      p.minute,
      p.score,
      fatigue,
      pulse,
      dismissals,
      71921 + i * 2000,
    );
    if (!total) total = batch;
    else {
      const f = batch.count / (total.count + batch.count);
      for (const key of ["results", "first", "comeBack"] as const) {
        const old = total[key];
        total[key] = old.map((v, j) => v * (1 - f) + batch[key][j] * f);
      }
      total.both = total.both * (1 - f) + batch.both * f;
      total.over = total.over * (1 - f) + batch.over * f;
      total.count += batch.count;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  if (state.lab !== lab) return;
  state.lab = { ...lab, result: total, pending: false };
  notify();
}
export function updateLab(patch: Partial<LabParams>) {
  if (!state.lab) return;
  state.lab = {
    key: state.lab.key,
    params: { ...state.lab.params, ...patch },
    pending: true,
  };
  const target = detailTarget();
  if (target) void runLab(target);
  notify();
}
export function resetLab() {
  if (!state.lab) return;
  state.lab = { key: state.lab.key, params: defaultLab(), pending: true };
  const target = detailTarget();
  if (target) void runLab(target);
  notify();
}
export function detailTarget(): DetailTarget | undefined {
  const d = getData();
  if (!d) return undefined;
  if (state.view === "matchup" && state.matchup) {
    const forecast = matchupForecast();
    if (forecast)
      return {
        kind: "custom",
        league: state.matchup.league,
        home: state.matchup.home,
        away: state.matchup.away,
        neutral: state.matchup.neutral,
        forecast,
      };
    return undefined;
  }
  const game = d.context.games.find((g) => g.id === state.selected);
  const forecast = game ? safeForecast(game) : undefined;
  return game && forecast ? { kind: "game", game, forecast } : undefined;
}

export function saveCourts(next: Library) {
  state.courts = next;
  try {
    localStorage.setItem("pv-courts", JSON.stringify(next));
  } catch {
    // Keep selections available in memory when browser storage is disabled.
  }
  notify();
}
