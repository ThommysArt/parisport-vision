import "./style.css";
import ids from "@vision/model/team-ids.json";
import { scorer } from "@vision/model";
import { selection } from "@vision/model/slip";
import {
  api,
  scoreboard,
  teamSheet,
  type EventGame,
} from "@vision/model/feeds";
import { conditions, weatherURL } from "@vision/model/conditions";
import type { Absence } from "@vision/model/context";
import {
  forecastGame,
  forecastMatchup,
  loadModel,
  type Forecast,
  type ModelData,
} from "./model";

const DAY = 86400000;
const app = document.getElementById("app")!;

type View = "fixtures" | "matchup" | "about";
type Mode = "games" | "warnings" | "shortlist" | "saved";
type MatchupResult = {
  league: string;
  home: string;
  away: string;
  neutral: boolean;
  forecast?: Forecast;
  error?: string;
};

const state = {
  view: "fixtures" as View,
  query: "",
  league: "",
  day: "",
  mode: "games" as Mode,
  selected: "",
  marketTotal: 2,
  marketHandicap: 1,
  favorites: new Set<string>(),
  changes: {} as Record<string, Absence[]>,
  custom: { league: "E0", home: "", away: "", neutral: false },
  matchup: undefined as MatchupResult | undefined,
  refreshing: false,
  now: Date.now(),
};

let data: ModelData | undefined;
const forecastCache = new Map<
  string,
  { minute: number; signature: string; value: Forecast }
>();
const enriching = new Set<string>();

const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );
const pct = (n: number) =>
  n < 0.005 ? "<1%" : n > 0.995 ? ">99%" : Math.round(n * 100) + "%";
const localDay = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
const dayLabel = (at: string) =>
  new Date(at).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
const timeLabel = (at: string) =>
  new Date(at).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
const number = (n: number, digits = 2) => n.toFixed(digits);
const signed = (n: number) => (n > 0 ? "+" : "") + number(n, 1);

function loadPreferences() {
  try {
    state.favorites = new Set(
      JSON.parse(localStorage.getItem("pv-favorites") ?? "[]") as string[],
    );
    state.changes = JSON.parse(
      localStorage.getItem("pv-changes") ?? "{}",
    ) as Record<string, Absence[]>;
  } catch {
    state.favorites = new Set();
    state.changes = {};
  }
}
function savePreferences() {
  try {
    localStorage.setItem("pv-favorites", JSON.stringify([...state.favorites]));
    localStorage.setItem("pv-changes", JSON.stringify(state.changes));
  } catch {
    /* Preferences are optional in private browsing. */
  }
}

function leagueName(code: string) {
  return data?.leagues[code]?.name ?? code;
}
function competitionLabel(game: EventGame) {
  const league = data?.leagues[game.league];
  return [game.tournament, league?.name].filter(Boolean).join(" · ");
}
function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}
function teamMark(name: string) {
  return `<span class="team-mark" aria-hidden="true">${esc(initials(name))}</span>`;
}
function badge(decision: string, warnings: Forecast["warnings"]) {
  const level = warnings.some((w) => w.level === "High")
    ? "high"
    : warnings.some((w) => w.level === "Watch")
      ? "watch"
      : "publish";
  return `<span class="badge ${esc(decision.toLowerCase())} ${level}">${esc(decision)}</span>`;
}
function bar(label: string, value: number, cls: string) {
  return `<div class="scoreline-row">
    <span class="label">${esc(label)}</span>
    <span class="bar"><i class="${cls}" style="width:${Math.max(1.5, value * 100).toFixed(2)}%"></i></span>
    <strong class="mono">${pct(value)}</strong>
  </div>`;
}
function probabilityStack(result: number[]) {
  return `<div class="probability-stack" aria-label="Result probabilities">
    ${result.map((p, i) => `<span class="prob-${["home", "draw", "away"][i]}" style="width:${(p * 100).toFixed(2)}%"></span>`).join("")}
  </div>`;
}

function forecastForGame(game: EventGame) {
  if (!data) throw Error("Model is not ready");
  const changes = state.changes[game.id] ?? [];
  const signature = JSON.stringify(changes);
  const minute = Math.floor(state.now / 60000);
  const key = "game:" + game.id + ":" + minute;
  const cached = forecastCache.get(key);
  if (cached?.signature === signature) return cached.value;
  const value = forecastGame(data, game, changes, state.now);
  forecastCache.set(key, { minute, signature, value });
  return value;
}
function safeForecast(game: EventGame) {
  try {
    return forecastForGame(game);
  } catch {
    return undefined;
  }
}

function windowDays() {
  const today = localDay(new Date(state.now));
  const anchor = data && data.asOf > today ? data.asOf : today;
  return Array.from({ length: 21 }, (_, i) => {
    const d = new Date(anchor + "T00:00:00");
    d.setDate(d.getDate() + i);
    return localDay(d);
  });
}
function eligibleGames() {
  if (!data) return [] as EventGame[];
  const days = windowDays();
  const start = Date.parse(days[0] + "T00:00:00");
  const end = start + 21 * DAY;
  const saved = state.mode === "saved";
  const query = state.query.trim().toLowerCase();
  return data.context.games
    .filter((game) => {
      const model = data!.leagues[game.league];
      if (
        game.score ||
        !model?.teams[game.home] ||
        !model.teams[game.away] ||
        (saved
          ? !state.favorites.has(game.id) || Date.parse(game.at) < start
          : Date.parse(game.at) < start || Date.parse(game.at) >= end)
      )
        return false;
      if (
        !saved &&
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
function visibleForecasts(games: EventGame[]) {
  const needForecasts = state.mode !== "games" || !!state.query;
  const forecasts = new Map<string, Forecast | undefined>();
  for (const game of games) {
    if (needForecasts || state.mode === "games")
      forecasts.set(game.id, safeForecast(game));
  }
  return forecasts;
}
function filteredGames() {
  const games = eligibleGames();
  const forecasts = visibleForecasts(games);
  if (state.mode === "warnings")
    return games.filter((g) =>
      forecasts.get(g.id)?.warnings.some((w) => w.level !== "Info"),
    );
  if (state.mode === "shortlist")
    return games.filter((g) => (forecasts.get(g.id)?.risk ?? 1) < 0.4);
  return games;
}

function gameCard(game: EventGame, forecast?: Forecast) {
  const selected = game.id === state.selected;
  const p = forecast?.m.result ?? [0, 0, 0];
  const alert = forecast?.warnings.find((w) => w.level !== "Info");
  const started = Date.parse(game.at) <= state.now;
  const quotes = game.quotes?.filter((q) => q.market === "result") ?? [];
  return `<button class="game ${selected ? "selected" : ""}" data-action="select-game" data-game="${esc(game.id)}" aria-label="Open ${esc(game.home)} vs ${esc(game.away)}">
    <span class="game-top">
      <span>${esc(dayLabel(game.at))} · ${esc(timeLabel(game.at))}</span>
      <span class="badge ${started ? "watch" : alert?.level === "High" ? "high" : alert ? "watch" : "publish"}">${started ? (game.score ? "FT " + game.score.join("–") : "Started") : forecast ? esc(forecast.decision) : esc(competitionLabel(game))}</span>
    </span>
    <span class="teams">
      <span class="team-line">${teamMark(game.home)}<span class="team-name">${esc(game.home)}</span></span>
      <span class="team-line">${teamMark(game.away)}<span class="team-name">${esc(game.away)}</span></span>
    </span>
    ${forecast ? `${probabilityStack(p)}<span class="between subtle" style="font-size:12px"><span>1X2</span><span class="mono">${pct(p[0])} · ${pct(p[1])} · ${pct(p[2])}</span></span><span class="subtle" style="font-size:12px">${esc(alert?.title ?? `${number(forecast.m.home)} – ${number(forecast.m.away)} expected goals`)}</span>` : `<span class="subtle" style="font-size:12px">${esc(competitionLabel(game))}</span>`}
    ${quotes.length ? `<span class="subtle mono" style="font-size:11px">Market ${quotes.map((q) => q.price.toFixed(2)).join(" / ")}</span>` : ""}
  </button>`;
}

function renderControls() {
  const days = windowDays();
  const leagues = Object.entries(data!.leagues).sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );
  return `<section class="panel pad controls-panel">
    <div class="controls">
      <label class="search"><span aria-hidden="true">⌕</span><input id="search" type="text" placeholder="Search teams, leagues or tournaments" value="${esc(state.query)}"></label>
      <div class="control-grid">
        <label class="field">Date<select id="day-filter">${days.map((d) => `<option value="${d}" ${state.day === d ? "selected" : ""}>${dayLabel(d + "T12:00:00Z")}</option>`).join("")}<option value="all" ${state.day === "all" ? "selected" : ""}>All 21 days</option></select></label>
        <label class="field">Competition<select id="league-filter"><option value="">All competitions</option>${leagues.map(([code, league]) => `<option value="${esc(code)}" ${state.league === code ? "selected" : ""}>${esc(league.name)}</option>`).join("")}</select></label>
        <label class="field">View<select id="mode-filter">${[
          ["games", "Games"],
          ["warnings", "Warnings"],
          ["shortlist", "Shortlist"],
          ["saved", "Saved"],
        ]
          .map(
            ([value, label]) =>
              `<option value="${value}" ${state.mode === value ? "selected" : ""}>${label}</option>`,
          )
          .join("")}</select></label>
      </div>
    </div>
    <div class="between"><h2 style="margin:0">Fixtures</h2><span class="subtle" id="list-count"></span></div>
  </section>`;
}

function renderList() {
  const host = document.getElementById("game-list");
  const count = document.getElementById("list-count");
  if (!host || !data) return;
  const games = filteredGames();
  if (count) count.textContent = games.length + " matches";
  host.innerHTML = games.length
    ? games.map((game) => gameCard(game, safeForecast(game))).join("")
    : `<div class="empty">No fixtures match this view. Try another day, competition or search.</div>`;
}

function marketDetailHTML(forecast: Forecast, home: string, away: string) {
  const { m } = forecast;
  const total = state.marketTotal;
  const totalLine = total + 0.5;
  const handicap = state.marketHandicap;
  const spread = handicap - 2.5;
  const lines = [0, 1, 2, 3, 4];
  return `<section class="panel pad">
    <h2>Markets</h2>
    <h3>Total goals</h3>
    <div class="segmented">${lines.map((i) => `<button data-action="market-total" data-value="${i}" class="${i === total ? "active" : ""}">${number(i + 0.5, 1)}</button>`).join("")}</div>
    <div class="market-row"><span class="name">Over ${totalLine.toFixed(1)}</span><span class="price">${pct(m.goals[total])}</span></div>
    <div class="market-row"><span class="name">Under ${totalLine.toFixed(1)}</span><span class="price">${pct(1 - m.goals[total])}</span></div>
    <h3 style="margin-top:18px">Both teams to score</h3>
    <div class="market-row"><span class="name">Yes</span><span class="price">${pct(m.both)}</span></div>
    <div class="market-row"><span class="name">No</span><span class="price">${pct(1 - m.both)}</span></div>
    <h3 style="margin-top:18px">Asian handicap · home ${signed(spread)}</h3>
    <div class="segmented">${lines.map((i) => `<button data-action="market-handicap" data-value="${i}" class="${i === handicap ? "active" : ""}">${signed(i - 2.5)}</button>`).join("")}</div>
    <div class="market-row"><span class="name">${esc(home)} ${signed(spread)}</span><span class="price">${pct(m.margin[handicap])}</span></div>
    <div class="market-row"><span class="name">${esc(away)} ${signed(-spread)}</span><span class="price">${pct(1 - m.margin[handicap])}</span></div>
    <h3 style="margin-top:18px">2UP · early payout</h3>
    <div class="market-row"><span class="name">${esc(home)} wins or leads by two</span><span class="price">${pct(m.early[0])}</span></div>
    <div class="market-row"><span class="name">${esc(away)} wins or leads by two</span><span class="price">${pct(m.early[1])}</span></div>
    <p class="note">Experimental. Assumes constant scoring rates. Actual settlement rules vary.</p>
    <h3 style="margin-top:18px">Most likely scores</h3>
    <div class="grid-3">${m.scores.map((s) => `<div class="metric"><strong>${s.x} – ${s.y}</strong><span class="subtle">${pct(s.p)}</span></div>`).join("")}</div>
  </section>`;
}

function scorerHTML(forecast: Forecast, home: string, away: string) {
  const { m, sides } = forecast;
  if (!sides.some((s) => s.candidates.length)) return "";
  return `<section class="panel pad"><h2>Anytime scorer estimates</h2>${sides
    .filter((s) => s.candidates.length)
    .map(
      (s) =>
        `<h3>${esc(s.team)}</h3>${s.candidates
          .map(
            (p) =>
              `<div class="market-row"><span class="name">${esc(p.name)}</span><span class="price">${pct(scorer(p, s.team === home ? m.home : m.away))}</span></div>`,
          )
          .join("")}`,
    )
    .join(
      "",
    )}<p class="note">Experimental. Assumes the player appears; based on shrunken goals per appearance.</p></section>`;
}

function forecastDetailHTML(options: {
  title: string;
  subtitle: string;
  home: string;
  away: string;
  at: string;
  forecast: Forecast;
  game?: EventGame;
  changesKey?: string;
}) {
  const { title, subtitle, home, away, at, forecast, game, changesKey } =
    options;
  const { m, sides, warnings, decision, risk } = forecast;
  const resultLabels = [home, "Draw", away];
  const route = forecast.ratingsOnly
    ? "National-team ratings with context"
    : forecast.useTrees
      ? "Boosted Poisson trees"
      : "Ratings and form blend";
  const changes = changesKey ? (state.changes[changesKey] ?? []) : [];
  const quotes = game?.quotes?.length
    ? game.quotes
        .map((q) => ({ ...selection(game, m, q), quote: q }))
        .sort((a, b) => b.probability - a.probability)
    : [];
  return `<div class="detail">
    <section class="panel pad">
      <div class="between" style="margin-bottom:16px"><div><p class="eyebrow">${esc(title)}</p><h2 style="margin:0">${esc(home)} <span class="subtle">vs</span> ${esc(away)}</h2><p class="subtle" style="margin:6px 0 0">${esc(subtitle)} · ${esc(at ? dayLabel(at) + " " + timeLabel(at) : "Hypothetical fixture")}</p></div>${game ? `<button class="icon-button" data-action="favorite" data-game="${esc(game.id)}">${state.favorites.has(game.id) ? "★ Saved" : "☆ Save"}</button>` : ""}</div>
      <div class="detail-hero">
        <div class="detail-teams">
          <div class="detail-team">${teamMark(home)}<span class="detail-team-name team-name">${esc(home)}</span></div>
          <div class="detail-team">${teamMark(away)}<span class="detail-team-name team-name">${esc(away)}</span></div>
        </div>
        <div class="scoreline">
          ${bar("1 · " + home, m.result[0], "prob-home")}
          ${bar("X · Draw", m.result[1], "prob-draw")}
          ${bar("2 · " + away, m.result[2], "prob-away")}
        </div>
      </div>
      <div class="result-grid" style="margin-top:18px">
        <div class="metric"><strong class="mono">${pct(m.result[0])}</strong><span class="subtle">${esc(home)} win</span></div>
        <div class="metric"><strong class="mono">${pct(m.result[1])}</strong><span class="subtle">Draw</span></div>
        <div class="metric"><strong class="mono">${pct(m.result[2])}</strong><span class="subtle">${esc(away)} win</span></div>
      </div>
      <div class="grid-3" style="margin-top:12px">
        <div class="metric"><strong class="mono">${number(m.home)}</strong><span class="subtle">${esc(home)} xG</span></div>
        <div class="metric"><strong class="mono">${number(m.away)}</strong><span class="subtle">${esc(away)} xG</span></div>
        <div class="metric"><strong class="mono">${risk === undefined ? "—" : pct(risk)}</strong><span class="subtle">Specialist risk</span></div>
      </div>
      <div class="between" style="margin-top:16px">${badge(decision, warnings)}<span class="subtle" style="font-size:12px">${esc(route)} · calculated in this browser</span></div>
    </section>
    ${marketDetailHTML(forecast, home, away)}
    <section class="panel pad">
      <h2>Specialist review</h2>
      ${warnings.length ? warnings.map((w) => `<div class="warning ${w.level.toLowerCase()}"><strong>${esc(w.title)}</strong><span>${esc(w.detail)}</span><span class="subtle">${esc(w.market)} · ${esc(w.level)}</span></div>`).join("") : `<p class="subtle">No material warnings. This is not a guarantee.</p>`}
      ${forecast.weather ? `<p class="note" style="margin-top:12px">Weather · ${forecast.weather.temp.toFixed(1)} °C, ${forecast.weather.rain.toFixed(1)} mm rain, ${forecast.weather.wind.toFixed(0)} km/h wind.</p>` : ""}
    </section>
    ${scorerHTML(forecast, home, away)}
    ${quotes.length ? `<section class="panel pad"><h2>Provider prices</h2>${quotes.map((q) => `<div class="market-row"><span class="name">${esc(q.label)}</span><span class="subtle mono">model ${pct(q.probability)} · price ${q.price.toFixed(2)}</span></div>`).join("")}<p class="note">DraftKings prices shown when supplied by the schedule feed. The app does not place bets.</p></section>` : ""}
    ${forecast.xi.some((xi) => xi.length) ? `<section class="panel pad"><h2>Projected lineups</h2><div class="grid-2">${forecast.xi.map((xi, i) => `<div><h3>${esc([home, away][i])}</h3><p class="subtle">${xi.map((p) => esc(p.name)).join(" · ")}</p>${sides[i]?.out.length ? `<p class="note">Unavailable: ${esc(sides[i].out.join(", "))}</p>` : ""}</div>`).join("")}</div></section>` : ""}
    ${changesKey ? `<section class="panel pad"><h2>Manual squad edits</h2><p class="subtle">These notes are stored only in this browser and are applied to forecasts for this match.</p><form class="absence-form" id="absence-form"><label class="field">Team<select name="team"><option>${esc(home)}</option><option>${esc(away)}</option></select></label><label class="field">Player name<input name="name" type="text" placeholder="Player name" required></label><label class="field">Reason<input name="reason" type="text" placeholder="Injury, suspension, doubt"></label><label class="field">Status<select name="status"><option value="out">Unavailable</option><option value="available">Available</option></select></label><label class="check wide"><input name="defender" type="checkbox"> Defending player</label><button class="button primary wide" type="submit">Apply to forecast</button></form>${changes.length ? `<div class="chip-list">${changes.map((c, i) => `<span class="chip">${esc(c.name)} · ${esc(c.team)} · ${c.available ? "available" : "out"}<button type="button" data-action="remove-absence" data-key="${esc(changesKey)}" data-index="${i}" aria-label="Remove ${esc(c.name)}">×</button></span>`).join("")}</div>` : ""}</section>` : ""}
  </div>`;
}

function renderDetail() {
  const host = document.getElementById("game-detail");
  if (!host || !data) return;
  const games = filteredGames();
  const selected = games.find((g) => g.id === state.selected) ?? games[0];
  if (selected) {
    state.selected = selected.id;
    const forecast = safeForecast(selected);
    if (forecast) {
      host.innerHTML = forecastDetailHTML({
        title: "Fixture forecast",
        subtitle: competitionLabel(selected),
        home: selected.home,
        away: selected.away,
        at: selected.at,
        forecast,
        game: selected,
        changesKey: selected.id,
      });
      void enrichGame(selected);
      return;
    }
  }
  host.innerHTML = `<div class="empty">Select a fixture to calculate its forecast.</div>`;
}

function renderFixtures() {
  const view = document.getElementById("view");
  if (!view || !data) return;
  view.innerHTML = `<div class="layout"><div style="display:grid;gap:14px;align-content:start"><div id="controls">${renderControls()}</div><section class="panel pad"><div id="game-list" class="list"></div></section></div><aside class="detail" id="game-detail"></aside></div>`;
  renderList();
  renderDetail();
}

function teamOptions() {
  const model = data?.leagues[state.custom.league];
  return Object.keys(model?.teams ?? {}).sort((a, b) => a.localeCompare(b));
}
function renderMatchup() {
  const view = document.getElementById("view");
  if (!view || !data) return;
  const leagues = Object.entries(data.leagues).sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );
  const result = state.matchup;
  const stale =
    result &&
    (result.league !== state.custom.league ||
      result.home !== state.custom.home ||
      result.away !== state.custom.away ||
      result.neutral !== state.custom.neutral);
  const shown = stale ? undefined : result;
  view.innerHTML = `<div class="layout" style="grid-template-columns:1fr">
    <section class="panel pad">
      <p class="eyebrow">Matchup lab</p><h2>Forecast any covered matchup</h2>
      <p class="subtle">The same local model calculates ratings, form context, warnings and markets. No server-side prediction API is used.</p>
      <div class="matchup-form">
        <label class="field">Competition<select id="custom-league">${leagues.map(([code, league]) => `<option value="${esc(code)}" ${state.custom.league === code ? "selected" : ""}>${esc(league.name)}</option>`).join("")}</select></label>
        <label class="field">Home team<input id="custom-home" type="text" list="team-options" placeholder="Home team" value="${esc(state.custom.home)}"></label>
        <label class="field">Away team<input id="custom-away" type="text" list="team-options" placeholder="Away team" value="${esc(state.custom.away)}"></label>
        <label class="check"><input id="custom-neutral" type="checkbox" ${state.custom.neutral ? "checked" : ""}> Neutral venue</label>
        <button class="button primary" data-action="run-matchup">Run model</button>
      </div>
      <datalist id="team-options">${teamOptions()
        .map((team) => `<option value="${esc(team)}"></option>`)
        .join("")}</datalist>
      ${shown?.error ? `<p class="status error" style="padding:12px 0 0">${esc(shown.error)}</p>` : ""}
    </section>
    <div id="matchup-result">${shown?.forecast ? forecastDetailHTML({ title: "Custom matchup", subtitle: leagueName(shown.league), home: shown.home, away: shown.away, at: "", forecast: shown.forecast }) : `<div class="empty">Choose a competition and two teams, then run the browser model.</div>`}</div>
  </div>`;
}

function renderAbout() {
  const view = document.getElementById("view");
  if (!view || !data) return;
  const teams = Object.values(data.leagues).reduce(
    (n, league) => n + Object.keys(league.teams).length,
    0,
  );
  const metrics = data.metrics.all;
  view.innerHTML = `<div class="layout" style="grid-template-columns:1fr">
    <section class="panel pad">
      <p class="eyebrow">About this website</p><h2>A browser-native forecast engine</h2>
      <p class="subtle">Parisport Vision ships its release pack to the browser. Ratings, form specialists, boosted trees, context adjustments and market math all execute locally in JavaScript. The page only fetches public fixtures, weather and team sheets when you ask or when a match is close to kickoff.</p>
      <div class="about-grid">
        <div class="about-card"><strong>${data.leagues ? Object.keys(data.leagues).length : 0}</strong><span class="subtle">model pools</span></div>
        <div class="about-card"><strong>${teams.toLocaleString()}</strong><span class="subtle">team ratings</span></div>
        <div class="about-card"><strong>${data.trainingRows.toLocaleString()}</strong><span class="subtle">training results</span></div>
        <div class="about-card"><strong>${metrics.n.toLocaleString()}</strong><span class="subtle">holdout matches</span></div>
        <div class="about-card"><strong>${pct(metrics.model.accuracy)}</strong><span class="subtle">holdout 1X2 accuracy</span></div>
        <div class="about-card"><strong>${data.asOf}</strong><span class="subtle">release date</span></div>
      </div>
      <p class="note">Probabilities are estimates, not guarantees. Coverage depends on the public release pack and any optional live feeds that load successfully.</p>
    </section>
  </div>`;
}

function render() {
  if (!data) return;
  app.innerHTML = `<header class="topbar">
    <div class="brand"><div class="mark">PV</div><div><p class="eyebrow">Parisport Vision</p><h1>Browser forecast model</h1></div></div>
    <div class="row"><span class="badge publish">Local inference</span><button class="button" data-action="refresh" ${state.refreshing ? "disabled" : ""}>${state.refreshing ? "Refreshing…" : "Refresh fixtures"}</button></div>
  </header>
  <nav class="nav" aria-label="Sections">
    ${(
      [
        ["fixtures", "Fixtures"],
        ["matchup", "Matchup lab"],
        ["about", "About"],
      ] as [View, string][]
    )
      .map(
        ([view, label]) =>
          `<button data-action="view" data-view="${view}" class="${state.view === view ? "active" : ""}">${label}</button>`,
      )
      .join("")}
  </nav>
  <div class="status ${state.refreshing ? "" : ""}" id="status">Release data ${esc(data.asOf)} · ${Object.keys(data.leagues).length} pools ready</div>
  <main id="view"></main>`;
  if (state.view === "fixtures") renderFixtures();
  else if (state.view === "matchup") renderMatchup();
  else renderAbout();
}
function setStatus(message: string, error = false) {
  const status = document.getElementById("status");
  if (status) {
    status.textContent = message;
    status.classList.toggle("error", error);
  }
}

async function getJson(url: string) {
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
async function enrichGame(game: EventGame) {
  if (!data || enriching.has(game.id)) return;
  enriching.add(game.id);
  try {
    const now = Date.now();
    const kick = Date.parse(game.at);
    let changed = false;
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
      forecastCache.clear();
      renderDetail();
      renderList();
    }
  } catch {
    /* Optional context stays absent when a provider fails. */
  } finally {
    enriching.delete(game.id);
  }
}

async function refreshFixtures() {
  if (!data || state.refreshing) return;
  state.refreshing = true;
  render();
  setStatus("Refreshing the next 21 days of fixtures");
  const days = Array.from({ length: 21 }, (_, i) =>
    new Date(Date.now() + i * DAY).toISOString().slice(0, 10),
  );
  const fresh: EventGame[] = [];
  let missed = 0;
  for (let i = 0; i < days.length; i += 4) {
    await Promise.all(
      days.slice(i, i + 4).map(async (day) => {
        try {
          fresh.push(
            ...scoreboard(
              await getJson(
                api +
                  "scoreboard?dates=" +
                  day.replaceAll("-", "") +
                  "&limit=1000",
              ),
              ids,
            ),
          );
        } catch {
          missed++;
        }
      }),
    );
  }
  const fetched = new Set(days);
  const byId = new Map(fresh.map((game) => [game.id + game.at, game]));
  const merged = data.context.games
    .filter((game) => !fetched.has(game.at.slice(0, 10)))
    .concat(fresh)
    .map((game) => byId.get(game.id + game.at) ?? game);
  data.context.games = [
    ...new Map(merged.map((game) => [game.id + game.at, game])).values(),
  ].sort((a, b) => a.at.localeCompare(b.at));
  forecastCache.clear();
  state.refreshing = false;
  render();
  setStatus(
    missed
      ? `Fixtures refreshed with ${missed} unavailable dates`
      : "Fixtures refreshed from ESPN",
    missed > 0,
  );
}

function resolveTeam(team: string) {
  const model = data?.leagues[state.custom.league];
  const needle = team.trim().toLowerCase();
  return Object.keys(model?.teams ?? {}).find(
    (name) => name.toLowerCase() === needle,
  );
}
function runMatchup() {
  if (!data) return;
  const home = resolveTeam(state.custom.home);
  const away = resolveTeam(state.custom.away);
  try {
    if (!home || !away)
      throw Error("Enter two teams covered by the selected competition");
    const forecast = forecastMatchup(
      data,
      state.custom.league,
      home,
      away,
      state.custom.neutral,
      state.now,
    );
    state.matchup = {
      league: state.custom.league,
      home,
      away,
      neutral: state.custom.neutral,
      forecast,
    };
  } catch (error) {
    state.matchup = {
      league: state.custom.league,
      home: state.custom.home,
      away: state.custom.away,
      neutral: state.custom.neutral,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  renderMatchup();
}

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const button = target.closest<HTMLElement>("[data-action]");
  if (!button || !data) return;
  const action = button.dataset.action;
  if (action === "view") {
    state.view = button.dataset.view as View;
    render();
  } else if (action === "select-game" && button.dataset.game) {
    state.selected = button.dataset.game;
    renderDetail();
    renderList();
  } else if (action === "favorite" && button.dataset.game) {
    const id = button.dataset.game;
    if (state.favorites.has(id)) state.favorites.delete(id);
    else state.favorites.add(id);
    savePreferences();
    renderList();
    renderDetail();
  } else if (action === "refresh") {
    void refreshFixtures();
  } else if (action === "run-matchup") {
    runMatchup();
  } else if (action === "market-total" || action === "market-handicap") {
    const value = Number(button.dataset.value);
    if (action === "market-total") state.marketTotal = value;
    else state.marketHandicap = value;
    renderDetail();
  } else if (action === "remove-absence") {
    const key = button.dataset.key;
    const index = Number(button.dataset.index);
    if (key && state.changes[key]) {
      state.changes[key].splice(index, 1);
      if (!state.changes[key].length) delete state.changes[key];
      savePreferences();
      forecastCache.clear();
      renderDetail();
      renderList();
    }
  }
});

app.addEventListener("input", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.id === "search") {
    state.query = target.value;
    renderList();
  } else if (target.id === "custom-home" || target.id === "custom-away") {
    if (target.id === "custom-home") state.custom.home = target.value;
    else state.custom.away = target.value;
    state.matchup = undefined;
  }
});
app.addEventListener("change", (event) => {
  const target = event.target as HTMLInputElement | HTMLSelectElement;
  if (target.id === "day-filter") {
    state.day = target.value;
    renderList();
    renderDetail();
  } else if (target.id === "league-filter") {
    state.league = target.value;
    renderList();
    renderDetail();
  } else if (target.id === "mode-filter") {
    state.mode = target.value as Mode;
    renderList();
    renderDetail();
  } else if (target.id === "custom-league") {
    state.custom.league = target.value;
    state.custom.home = "";
    state.custom.away = "";
    state.matchup = undefined;
    renderMatchup();
  } else if (
    target.id === "custom-neutral" &&
    target instanceof HTMLInputElement
  ) {
    state.custom.neutral = target.checked;
    state.matchup = undefined;
  }
});
app.addEventListener("submit", (event) => {
  const form = event.target as HTMLFormElement;
  if (form.id !== "absence-form" || !data) return;
  event.preventDefault();
  const game = data.context.games.find((g) => g.id === state.selected);
  const key = game?.id;
  if (!game || !key) return;
  const formData = new FormData(form);
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const absence: Absence = {
    team: String(formData.get("team") ?? game.home),
    name,
    reason: String(formData.get("reason") ?? "").trim() || "Manual update",
    defender: formData.get("defender") === "on",
    available: formData.get("status") === "available",
  };
  state.changes[key] = [...(state.changes[key] ?? []), absence];
  savePreferences();
  forecastCache.clear();
  renderList();
  renderDetail();
});

function showLoading() {
  app.innerHTML = `<main class="loading"><div class="loading-card"><div class="mark" style="margin:0 auto 18px">PV</div><p class="eyebrow">Parisport Vision</p><h1>Loading the local model</h1><p class="subtle">Fitting ratings and specialists in your browser. The first load can take a few seconds.</p><div class="progress"><i></i></div><p class="note" id="load-message">Reading the release pack</p></div></main>`;
}
function showError(error: unknown) {
  app.innerHTML = `<main class="loading"><div class="loading-card"><h1>Model failed to load</h1><p class="subtle">${esc(error instanceof Error ? error.message : error)}</p><button class="button primary" onclick="location.reload()">Try again</button></div></main>`;
}

loadPreferences();
showLoading();
try {
  data = await loadModel((message) => {
    const el = document.getElementById("load-message");
    if (el) el.textContent = message;
  });
  state.day = windowDays()[0];
  const first = eligibleGames()[0];
  if (first) state.selected = first.id;
  render();
  setInterval(() => {
    state.now = Date.now();
    if (state.view === "fixtures") {
      renderList();
      renderDetail();
    }
  }, 60000);
} catch (error) {
  showError(error);
}
