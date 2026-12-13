import "./style.css";
import ids from "@vision/model/team-ids.json";
import benchmark from "@vision/model/benchmark.json";
import { scorer } from "@vision/model";
import {
  assess,
  criteria,
  eventChoices,
  rank,
  selection,
  type Criteria,
  type Pick,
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
import {
  momentum,
  projection,
  sameName,
  type Absence,
} from "@vision/model/context";
import { analogues, simulate } from "@vision/model/specialists";
import { DAY } from "@vision/model/fit";
import type { Fixture } from "@vision/model";
import {
  forecastGame,
  forecastMatchup,
  loadModel,
  type Forecast,
  type ModelData,
} from "./model";
import {
  badge,
  bar,
  dayLabel,
  esc,
  flags,
  isoDay,
  localDay,
  number,
  pct,
  probabilityStack,
  shortDay,
  signed,
  teamMark,
  timeLabel,
} from "./util";

const app = document.getElementById("app")!;

type View = "matches" | "slip" | "matchup" | "history" | "settings";
type Mode = "games" | "leagues" | "warnings" | "shortlist" | "saved";
type Appearance = "system" | "light" | "dark";
type DetailTarget =
  | { kind: "game"; game: EventGame; forecast: Forecast }
  | {
      kind: "custom";
      league: string;
      home: string;
      away: string;
      neutral: boolean;
      forecast: Forecast;
    };
type LabParams = {
  minute: number;
  score: [number, number];
  red: number;
  pulse: number;
  pace: [number, number];
  load: number;
  depth: number;
};
type LabState = {
  key: string;
  params: LabParams;
  result?: ReturnType<typeof simulate>;
  pending: boolean;
};
type MatchupResult = {
  league: string;
  home: string;
  away: string;
  neutral: boolean;
};

const state = {
  view: "matches" as View,
  mode: "games" as Mode,
  query: "",
  league: "",
  day: "",
  selected: "",
  teamSide: 0,
  openPlayer: "",
  marketTotal: 2,
  marketHandicap: 1,
  appearance: "system" as Appearance,
  material: true,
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
    built: undefined as { filter: Criteria; at: number } | undefined,
    attempted: false,
    chosen: undefined as string[] | undefined,
    swap: "",
    showSlip: false,
    limit: 40,
  },
  historyPool: "domestic" as keyof typeof benchmark,
  refreshing: false,
  warning: "",
  status: "",
  now: Date.now(),
};

let data: ModelData | undefined;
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

function loadPreferences() {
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
      (localStorage.getItem("pv-appearance") as Appearance) || "system";
    state.material = localStorage.getItem("pv-material") !== "0";
  } catch {
    state.favorites = new Set();
    state.changes = {};
    state.pinned = {};
  }
}
function savePreferences() {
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
      JSON.stringify({ asOf: data.asOf, checked: data.checked }),
    );
  } catch {
    /* Checked prices are refreshable. */
  }
}
function restoreChecked() {
  if (!data) return;
  try {
    const saved = JSON.parse(localStorage.getItem("pv-checked") ?? "null") as {
      asOf?: string;
      checked?: Record<string, number>;
    } | null;
    if (saved?.asOf === data.asOf && saved.checked)
      data.checked = { ...data.checked, ...saved.checked };
  } catch {
    /* Keep bundled checks. */
  }
}

function applyTheme() {
  const system = matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
  const theme = state.appearance === "system" ? system : state.appearance;
  document.documentElement.dataset.theme = theme;
  document.body.classList.toggle("material", state.material);
}
matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
  if (state.appearance === "system") applyTheme();
});

function leagueName(code: string) {
  return data?.leagues[code]?.name ?? code;
}
function competitionLabel(game: EventGame) {
  const league = data?.leagues[game.league];
  return [game.tournament, league?.name].filter(Boolean).join(" · ");
}

function forecastForGame(game: EventGame) {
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
function safeForecast(game: EventGame) {
  try {
    return forecastForGame(game);
  } catch {
    return undefined;
  }
}
function matchupForecast(): Forecast | undefined {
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

function scheduleDays() {
  const today = localDay(new Date(state.now));
  return Array.from({ length: 21 }, (_, i) => {
    const d = new Date(today + "T00:00:00");
    d.setDate(d.getDate() + i);
    return localDay(d);
  });
}
function utcDays() {
  return Array.from({ length: 21 }, (_, i) => isoDay(Date.now() + i * DAY));
}
function eligibleGames() {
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
      if (saved) {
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
          flags[game.league]?.[1] ?? "",
        ].some((part) => part.toLowerCase().includes(query))
      )
        return false;
      return true;
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}
function forecastsFor(games: EventGame[]) {
  const map = new Map<string, Forecast | undefined>();
  for (const game of games) map.set(game.id, safeForecast(game));
  return map;
}
function filteredGames() {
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

function gameCard(game: EventGame, forecast: Forecast | undefined) {
  const selected = game.id === state.selected;
  const started = Date.parse(game.at) <= state.now;
  const alert = forecast?.warnings.find((w) => w.level !== "Info");
  const fav = state.favorites.has(game.id);
  const p = forecast?.m.result;
  return `<div class="game ${selected ? "selected" : ""}">
    <button class="fav" data-action="favorite" data-game="${esc(game.id)}" aria-label="${fav ? "Unsave" : "Save"} ${esc(game.home)} vs ${esc(game.away)}">${fav ? "★" : "☆"}</button>
    <button class="game-open" data-action="select-game" data-game="${esc(game.id)}">
      <span class="game-top">
        <span>${esc(dayLabel(game.at))} · ${esc(timeLabel(game.at))}</span>
        ${started ? `<span class="badge watch">${game.score ? "FT " + game.score.join("–") : "Started"}</span>` : forecast ? badge(forecast.decision, forecast.warnings) : `<span class="badge">${esc(competitionLabel(game))}</span>`}
      </span>
      <span class="teams">
        <span class="team-line">${teamMark(game.home)}<span class="team-name">${esc(game.home)}</span></span>
        <span class="team-line">${teamMark(game.away)}<span class="team-name">${esc(game.away)}</span></span>
      </span>
      ${
        p
          ? `${probabilityStack(p)}<span class="between subtle" style="font-size:12px"><span>1X2</span><span class="mono">${pct(p[0])} · ${pct(p[1])} · ${pct(p[2])}</span></span><span class="subtle" style="font-size:12px">${esc(alert?.title ?? `${number(forecast!.m.home)} – ${number(forecast!.m.away)} expected goals`)}</span>`
          : `<span class="subtle" style="font-size:12px">${esc(competitionLabel(game))}</span>`
      }
      ${game.quotes?.length ? `<span class="subtle mono" style="font-size:11px">Market ${game.quotes.map((q) => q.price.toFixed(2)).join(" / ")}</span>` : ""}
    </button>
  </div>`;
}

function renderControls() {
  const days = scheduleDays();
  const leagues = Object.entries(data!.leagues).sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );
  const modes: [Mode, string][] = [
    ["games", "Games"],
    ["leagues", "Leagues"],
    ["warnings", "Warnings"],
    ["shortlist", "Shortlist"],
    ["saved", "Saved"],
  ];
  return `<section class="panel pad">
    <div class="controls">
      <label class="search"><span aria-hidden="true">⌕</span><input id="search" type="text" placeholder="Search teams, leagues or tournaments" value="${esc(state.query)}"></label>
      <div class="mode-tabs">${modes
        .map(
          ([value, label]) =>
            `<button data-action="mode" data-mode="${value}" class="${state.mode === value ? "active" : ""}">${label}</button>`,
        )
        .join("")}</div>
      <div class="control-grid">
        <label class="field">Date<select id="day-filter">${days
          .map(
            (d) =>
              `<option value="${d}" ${state.day === d ? "selected" : ""}>${shortDay(d)}</option>`,
          )
          .join(
            "",
          )}<option value="all" ${state.day === "all" ? "selected" : ""}>All 21 days</option></select></label>
        <label class="field">Competition<select id="league-filter"><option value="">All competitions</option>${leagues
          .map(
            ([code, league]) =>
              `<option value="${esc(code)}" ${state.league === code ? "selected" : ""}>${esc(league.name)}</option>`,
          )
          .join("")}</select></label>
      </div>
    </div>
  </section>`;
}

function renderList() {
  const host = document.getElementById("game-list");
  const count = document.getElementById("list-count");
  if (!host || !data) return;
  const directory = state.mode === "leagues" && !state.query.trim();
  const games = directory ? eligibleGames() : filteredGames();
  const forecasts = directory
    ? new Map<string, Forecast | undefined>()
    : forecastsFor(games);
  if (count)
    count.textContent = directory
      ? Object.keys(data.leagues).length + " competitions"
      : games.length + " matches";
  if (directory) {
    host.innerHTML = Object.entries(data.leagues)
      .sort((a, b) => a[1].name.localeCompare(b[1].name))
      .map(([code, league]) => {
        const rows = games.filter((g) => g.league === code);
        if (!rows.length) return "";
        return `<button class="league-card" data-action="league" data-league="${esc(code)}">
          <span class="league-flag">${flags[code]?.[0] ?? "•"}</span>
          <span class="league-name">${esc(league.name)}</span>
          <span class="subtle">${[...new Set(rows.map((g) => g.tournament || flags[code]?.[1] || league.name))].join(" · ")}</span>
          <strong>${rows.length}</strong>
        </button>`;
      })
      .join("");
    return;
  }
  const flagged = games.filter((g) =>
    forecasts.get(g.id)?.warnings.some((w) => w.level !== "Info"),
  );
  const visible =
    state.mode === "warnings"
      ? flagged
      : state.mode === "shortlist"
        ? games.filter((g) => (forecasts.get(g.id)?.risk ?? 1) < 0.4)
        : games;
  if (!visible.length) {
    host.innerHTML = `<div class="empty">${
      state.mode === "saved"
        ? "No saved matches in the schedule. Tap the star beside a match to follow it here."
        : state.mode === "warnings"
          ? "No active warnings in this view."
          : state.mode === "shortlist"
            ? "No shortlisted fixtures. The form favorite’s estimated risk of failing to win is below 40%."
            : state.query
              ? "No results. Try another team or league."
              : "No scheduled matches. Choose a different day or browse the three-week schedule."
    }</div>`;
    return;
  }
  const groups = [...new Set(visible.map((g) => g.league))].sort((a, b) =>
    leagueName(a).localeCompare(leagueName(b)),
  );
  host.innerHTML = groups
    .map((code) => {
      const rows = visible.filter((g) => g.league === code);
      return `<section class="league-group">
        <header><strong>${esc(leagueName(code))}</strong><span class="subtle">${rows.length}</span></header>
        ${rows.map((g) => gameCard(g, forecasts.get(g.id))).join("")}
      </section>`;
    })
    .join("");
}
function segments(labels: string[], value: number, action: string, extra = "") {
  return `<div class="segmented">${labels
    .map(
      (label, i) =>
        `<button data-action="${action}" data-value="${i}" ${extra} class="${i === value ? "active" : ""}">${esc(label)}</button>`,
    )
    .join("")}</div>`;
}
function resultRow(label: string, p: number[]) {
  return `<div class="result-row">
    <span>${esc(label)}</span>
    ${p
      .map(
        (n, i) =>
          `<strong class="${n === Math.max(...p) ? "mint" : ""}">${pct(n)}</strong>`,
      )
      .join("")}
  </div>`;
}

function reviewHTML(target: DetailTarget) {
  const r = target.forecast;
  const descriptions: Record<string, string> = {
    Publish: "The checks found no blocking issue. Outcomes remain uncertain.",
    Qualify: "Read the caveats before using this forecast.",
    Wait: "Check again when starting lineups arrive. Excluded from automatic picks.",
    Reconsider: "Material risk detected. Compare alternative scenarios.",
    Abstain:
      "Conflicting or incomplete evidence. Excluded from automatic picks.",
  };
  const warnings = r.warnings
    .map(
      (w) => `<div class="warning ${w.level.toLowerCase()}">
        <strong>${esc(w.title)}</strong><span>${esc(w.detail)}</span>
        <span class="subtle">${esc(w.market)} · ${esc(w.level)}</span>
      </div>`,
    )
    .join("");
  const rows: [string, number[] | undefined][] = [
    ["Team ratings", r.base.result],
    ["Form & strength", r.challenger?.result],
    ["Boosted trees", r.trees?.result],
    ["With context", r.m.result],
  ];
  return `<section class="panel pad">
    <div class="between" style="margin-bottom:14px"><div><p class="eyebrow">Specialist review</p><h2 style="margin:0">${esc(r.decision)}</h2></div>${badge(r.decision, r.warnings)}</div>
    <p class="subtle">${esc(descriptions[r.decision] ?? "")}</p>
    ${warnings || `<p class="subtle">No material warnings. This is not a guarantee.</p>`}
  </section>
  <section class="panel pad">
    <h2>Forecasts</h2>
    ${rows
      .filter(([, p]) => p)
      .map(([label, p]) => resultRow(label, p!))
      .join("")}
    ${r.ratingsOnly ? `<p class="note">National teams use ratings with context. Form is an independent check.</p>` : ""}
    ${r.trees ? `<p class="note">${r.useTrees ? "International clubs use boosted trees with context. The other models provide independent checks." : "Boosted trees compare patterns across competitions. This model is being evaluated separately here."}</p>` : ""}
    ${r.risk !== undefined ? `<p class="note">Estimated risk that the form model’s favored side fails to win · ${pct(r.risk)}. Experimental, learned from earlier matches.</p>` : ""}
  </section>
  ${
    r.reports.length
      ? `<section class="panel pad"><h2>Club news</h2><p class="note">Recent ESPN reports tagged to either team. Headlines can include speculation. They have no direct effect on probabilities.</p>${r.reports
          .map(
            (item) =>
              `<a class="news-link" href="${esc(item.url)}" target="_blank" rel="noreferrer"><span class="subtle">${esc(dayLabel(item.published))} · ${esc(item.topic)}</span><strong>${esc(item.title)} ↗</strong></a>`,
          )
          .join("")}</section>`
      : ""
  }
  ${
    r.venue
      ? `<section class="panel pad"><h2>${esc(r.venue.city)}</h2>
        ${r.venue.distance !== undefined ? `<p class="note">Approx. ${r.venue.distance.toLocaleString()} km from the away team’s usual home city. Actual travel can differ.</p>` : ""}
        <p class="note">${r.weather ? `Kickoff forecast · ${r.weather.temp} °C · ${r.weather.rain} mm rain · ${r.weather.wind} km/h wind · Open-Meteo` : "Kickoff weather unavailable"}</p>
      </section>`
      : ""
  }`;
}

function ensureLive(game: EventGame) {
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
      if (state.selected === game.id && state.view === "matches")
        renderMatchDetail();
    })
    .catch(() => {
      liveFeeds.set(game.id, { error: true, at: Date.now() });
    })
    .finally(() => liveFetching.delete(game.id));
}

function attackHTML(target: DetailTarget) {
  if (!data) return "";
  const fixture = targetFixture(target);
  const game = target.kind === "game" ? target.game : undefined;
  if (game) ensureLive(game);
  const r = target.forecast;
  const rates = [r.m.home, r.m.away];
  const league = data.leagues[fixture.league];
  const projectionByTeam = projection(
    fixture,
    data.context,
    rates,
    league?.firstHalf ?? 0.45,
  );
  const feed = game ? liveFeeds.get(game.id)?.feed : undefined;
  const feedError = game ? liveFeeds.get(game.id)?.error : false;
  const played =
    feed?.state === "post" ? 90 : feed?.state === "in" ? feed.minute : 0;
  const observed = momentum(feed?.plays ?? []);
  const pulse = feed ? Math.tanh((observed[played - 1] ?? 0) / 6) : 0;
  const simulation =
    played < 90
      ? simulate(
          rates,
          2000,
          played,
          feed?.score ?? [0, 0],
          r.fatigue,
          pulse,
          feed?.dismissals ?? [0, 0],
          71921,
          projectionByTeam,
        )
      : undefined;
  const projected = Array.from(
    { length: 90 },
    (_, i) => simulation?.pressure[Math.floor(i / 5)] ?? 0,
  );
  const peak = Math.max(6, ...observed.map(Math.abs));
  const goals = feed?.plays.filter((p) => p.goal) ?? [];
  const live = played > 0 && !!feed?.plays.length;
  const columns = Array.from({ length: 90 }, (_, i) => {
    const actual = i < played;
    const value = actual ? observed[i] / peak : projected[i];
    const h = Math.abs(value) * 51;
    const cls = value >= 0 ? "mh" : "ma";
    const pos = value >= 0 ? "bottom:50%" : "top:50%";
    return `<i class="${cls} ${actual ? "actual" : "projected"}" style="${pos};height:${h.toFixed(1)}px"></i>`;
  }).join("");
  const windows = simulation
    ? simulation.windows
        .map((w, i) => ({ w, i }))
        .filter(({ i }) => played < (i + 1) * 15)
        .map(
          ({ w, i }) => `<div class="window-row">
            <span>${Math.max(played, i * 15)}–${(i + 1) * 15}′</span>
            ${w
              .map(
                (v, j) =>
                  `<span class="window-cell"><strong>${pct(v)}</strong><i style="width:${(v * 100).toFixed(1)}%;background:${["var(--mint)", "var(--muted)", "var(--other)"][j]}"></i></span>`,
              )
              .join("")}
          </div>`,
        )
        .join("")
    : "";
  const reportRows = (
    [
      ["Projected goals", rates],
      [
        "First half",
        projectionByTeam.map((values) =>
          values.slice(0, 9).reduce((a, b) => a + b, 0),
        ),
      ],
      [
        "Second half",
        projectionByTeam.map((values) =>
          values.slice(9).reduce((a, b) => a + b, 0),
        ),
      ],
    ] as [string, number[]][]
  )
    .map(
      ([label, values]) => `<div class="attack-row">
        <strong class="mint">${values[0].toFixed(2)}</strong>
        <span>${esc(label)}</span>
        <strong class="other">${values[1].toFixed(2)}</strong>
        <div class="attack-bar"><i class="mint" style="flex:${values[0]}"></i><i class="other" style="flex:${values[1]}"></i></div>
      </div>`,
    )
    .join("");
  return `<section class="panel pad">
    <div class="between"><div><p class="eyebrow">Game momentum</p><h2 style="margin:0">${live ? (feed?.state === "post" ? "Full time" : feed?.clock || played + "′") : "Projection"}</h2></div>${feed && feed.state !== "pre" ? `<strong>${feed.score.join(" – ")}</strong>` : ""}</div>
    <div class="between"><strong class="mint">${esc(fixture.home)}</strong><strong class="other">${esc(fixture.away)}</strong></div>
    ${feed?.dismissals.some(Boolean) ? `<p class="note danger">Red cards · ${feed.dismissals.join(" – ")}</p>` : ""}
    ${simulation && feed?.state === "in" ? `<p class="note mint">Live 1X2 · ${simulation.results.map(pct).join("  /  ")} · 2,000 scenarios from the current score, clock and pressure.</p>` : ""}
    <div class="momentum" aria-label="Observed and projected momentum">
      ${columns}
      ${played > 0 && played < 90 ? `<i class="momentum-now" style="left:${((played / 90) * 100).toFixed(2)}%"></i>` : ""}
      ${goals
        .map(
          (p) =>
            `<i class="momentum-goal ${p.side ? "away" : "home"}" style="left:${Math.min(98, (p.minute / 90) * 100).toFixed(2)}%" title="${esc(p.player)} ${p.minute}′"></i>`,
        )
        .join("")}
    </div>
    <div class="momentum-labels">${["0′", "15′", "30′", "HT", "60′", "75′", "90′"].map((l) => `<span>${l}</span>`).join("")}</div>
    ${feedError ? `<p class="note warn">Live update unavailable. ${feed ? "Showing last known events." : "No live events shown."}</p>` : ""}
    ${live ? `<p class="note">Solid bars show five-minute pressure from ESPN shots, corners and goals. Dots mark reported goals. ${played < 90 ? "The vertical line marks the latest minute. Updates every minute." : ""}</p>` : ""}
    ${live && feed?.plays.every((p) => p.goal) ? `<p class="note">Only goals reported so far. Other attacking events may be missing.</p>` : ""}
    ${played > 0 && !live ? `<p class="note">Event coverage unavailable for elapsed minutes.</p>` : ""}
    ${played < 90 ? `<p class="note">Muted bars project the stronger attack in each five-minute period across simulated paths. The score, cards, fatigue and recent pressure shift the balance. These bars show relative scoring intensity, not a prediction of each attack.</p>` : ""}
  </section>
  ${
    simulation
      ? `<section class="panel pad"><h2>Scoring windows</h2><p class="note">2,000 paths using team timing, score changes, fatigue and cards. Each side can score in the same window.</p>
        <div class="window-head"><span>Minute</span><span>Home</span><span>No goal</span><span>Away</span></div>
        ${windows}</section>`
      : ""
  }
  <section class="panel pad"><h2>Attacking report</h2>${reportRows}<p class="note">Experimental · ${data.context.profiles[fixture.home]?.games || 0} home-team and ${data.context.profiles[fixture.away]?.games || 0} away-team samples through ${data.context.profileDate}. Sparse coverage leans on league averages.</p></section>`;
}

function targetFixture(target: DetailTarget): Fixture {
  return target.kind === "game"
    ? target.game
    : {
        league: target.league,
        home: target.home,
        away: target.away,
        neutral: target.neutral,
        at: "",
      };
}
function matchKey(target: DetailTarget) {
  const f = targetFixture(target);
  return target.kind === "game"
    ? target.game.id
    : [f.league, f.home, f.away].join("|");
}

function teamsHTML(target: DetailTarget) {
  const r = target.forecast;
  const f = targetFixture(target);
  const i = state.teamSide;
  const form = r.expert?.teams[i];
  const profile = r.profiles[i];
  const xi = r.xi[i];
  const recentRows = form
    ? form.recent
        .map(([d, x, y, q, against, real, known], k) => {
          const opp = form.opponents[k];
          return `<div class="form-row">
            <span class="form-score ${x > y ? "win" : x < y ? "loss" : ""}">${x} – ${y}</span>
            <span class="form-op"><strong>${esc(opp?.name ?? "")}</strong><em>${esc(opp?.venue ?? "")} · ${dayLabel(new Date(d * DAY + 12 * 3600000).toISOString())}</em></span>
            <span class="subtle">${known ? (real ? "xG " : "Proxy ") + q.toFixed(2) + " – " + against.toFixed(2) : "No chance data"}</span>
          </div>`;
        })
        .join("")
    : "";
  const tactical = profile
    ? `<section class="panel pad"><h2>Tactical profile</h2><p class="note">${profile.matches} sampled games through ${profile.last} · last shape ${profile.formation || "unknown"}</p>
      ${(
        [
          ["Possession", profile.possession],
          ["Shots", profile.shots],
          ["Long balls", profile.direct],
          ["Crosses", profile.crosses],
          ["Corners", profile.corners],
          ["Saves", profile.saves],
          ["XI changes", profile.rotation],
        ] as const
      )
        .map(
          ([label, v]) =>
            `<div class="stat"><span>${label}</span><strong>${v == null ? "—" : v.toFixed(1) + (label === "Possession" ? "%" : "")}</strong></div>`,
        )
        .join("")}
      ${profile.coach ? `<p class="note">Manager on ${profile.coach.date} · ${profile.coach.name}. Historical record only.</p>` : ""}</section>`
    : "";
  const standings = r.standings
    ? `<section class="panel pad"><h2>Points scenarios</h2><p class="note">${r.standings[i].points} points from ${r.standings[i].played} matches. Points rank with every other team held fixed.</p>
      <div class="standings">${["Current", "Draw", "Win"]
        .map(
          (k, j) =>
            `<div><span class="subtle">${k}</span><strong>#${[r.standings![i].rank, r.standings![i].drawRank, r.standings![i].winRank][j]}</strong></div>`,
        )
        .join("")}</div>
      <p class="note">Calculated from results. Excludes deductions, tiebreakers and split-stage rules.</p></section>`
    : "";
  const xiRows = xi
    .map((p) => {
      const open = state.openPlayer === p.name;
      return `<div class="xi">
        <button class="xi-row" data-action="player" data-name="${esc(p.name)}">
          <span class="pos">${esc(p.position)}</span><span class="xi-name">${esc(p.name)}</span>
          <span class="subtle">${targetFixture(target).lineups ? "XI" : pct(p.chance)}</span>
          <span>${open ? "▾" : "▸"}</span>
        </button>
        ${open ? `<div class="xi-detail"><p class="note">${p.games} appearances · ${p.starts} starts · ${p.minutes} estimated minutes · ${p.goals} goals · ${p.assists} assists · ${p.shots} shots</p>${p.links?.length ? `<p class="note">Frequent co-starters · ${esc(p.links.join(", "))}</p>` : ""}${p.career ? `<p class="note">Historical sample since 2016 · ${p.career[0]} appearances, ${p.career[1]} goals and ${p.career[2]} assists. May overlap the recent sample.</p>` : ""}</div>` : ""}
      </div>`;
    })
    .join("");
  return `<div class="segmented team-seg">${[f.home, f.away]
    .map(
      (name, n) =>
        `<button data-action="team-side" data-value="${n}" class="${n === i ? "active" : ""}">${esc(name)}</button>`,
    )
    .join("")}</div>
  ${
    form
      ? `<section class="panel pad"><h2>Recent form</h2>
        <div class="form-chips">${form.recent
          .slice(0, 5)
          .map(
            ([, x, y]) =>
              `<span class="form-chip ${x > y ? "win" : x < y ? "loss" : ""}">${x > y ? "W" : x < y ? "L" : "D"}</span>`,
          )
          .join("")}</div>
        <p class="note">H home · A away · N neutral. Newest first · ${form.played} matches in this competition pool.</p>
        ${recentRows}</section>`
      : ""
  }
  ${standings}${tactical}
  <section class="panel pad"><h2>${targetFixture(target).lineups ? "Confirmed XI" : "Projected starters"}</h2>
    <p class="note">${!xi.length ? "No current lineup evidence." : targetFixture(target).lineups ? "Official team sheet from the match feed." : "Weighted recent starts, positions and availability. Tap a player to inspect their record."}</p>
    ${xiRows}</section>
  ${teamNewsHTML(r.sides, matchKey(target))}`;
}

function teamNewsHTML(sides: Forecast["sides"], key: string) {
  const changes = state.changes[key] ?? [];
  const reasons = [
    "Injury",
    "Suspension",
    "International duty",
    "Other absence",
    "Available",
  ];
  return `<section class="panel pad">
    <h2>Team news & manual edits</h2>
    <p class="note">Context adjustments are estimates. FPL covers the Premier League. Transfermarkt reports cover other leagues. News may be incomplete or change before kickoff.</p>
    <form class="absence-form" id="absence-form" data-key="${esc(key)}">
      <label class="field">Team<select name="team">${sides
        .map((s) => `<option>${esc(s.team)}</option>`)
        .join("")}</select></label>
      <label class="field">Player<input name="name" type="text" placeholder="Player name" required></label>
      <label class="field">Reason<select name="reason">${reasons
        .map((r) => `<option>${r}</option>`)
        .join("")}</select></label>
      <label class="check wide"><input name="defender" type="checkbox"> Defender or goalkeeper</label>
      <button class="button primary wide" type="submit">Apply to forecast</button>
    </form>
    ${
      changes.length
        ? `<div class="chip-list">${changes
            .map(
              (c, i) =>
                `<span class="chip">${esc(c.name)} · ${esc(c.team)} · ${c.available ? "available" : "out"}<button type="button" data-action="remove-absence" data-key="${esc(key)}" data-index="${i}" aria-label="Remove ${esc(c.name)}">×</button></span>`,
            )
            .join("")}</div>`
        : ""
    }
  </section>`;
}

function labKey(target: DetailTarget) {
  return target.kind === "game"
    ? "game:" + target.game.id
    : "custom:" + [target.league, target.home, target.away].join("|");
}
function defaultLab(): LabParams {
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
function ensureLab(target: DetailTarget) {
  const key = labKey(target);
  if (state.lab?.key === key) return;
  state.lab = { key, params: defaultLab(), pending: true };
  void runLab(target);
}
async function runLab(target: DetailTarget) {
  const lab = state.lab;
  const key = labKey(target);
  if (!lab || lab.key !== key || !data) return;
  const r = target.forecast;
  const f = targetFixture(target);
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
  render();
}
function labHTML(target: DetailTarget) {
  const f = targetFixture(target);
  const key = labKey(target);
  if (state.lab?.key !== key) ensureLab(target);
  const lab = state.lab!;
  const p = lab.params;
  const before = Math.floor((Date.parse(f.at) || Date.now()) / DAY);
  const similar = analogues(target.forecast.expert, before);
  const result = lab.result;
  const minuteButtons = [
    ["Kickoff", 0],
    ["30′", 30],
    ["HT", 45],
    ["60′", 60],
    ["75′", 75],
  ] as const;
  return `<section class="panel pad">
    <h2>What if?</h2>
    <p class="note">Set the score and minute. Each simulated path adapts to the score, clock, dismissals, substitutions and fatigue. This scenario stays separate from the published forecast.</p>
    <div class="segmented">${minuteButtons
      .map(
        ([label, value]) =>
          `<button data-action="lab-minute" data-value="${value}" class="${p.minute === value ? "active" : ""}">${label}</button>`,
      )
      .join("")}</div>
    <div class="between"><button class="icon-button" data-action="lab-step" data-value="-1" ${p.minute <= 0 ? "disabled" : ""}>−</button><strong>Minute ${p.minute}′</strong><button class="icon-button" data-action="lab-step" data-value="1" ${p.minute >= 90 ? "disabled" : ""}>+</button></div>
    ${[f.home, f.away]
      .map(
        (team, i) => `<div class="score-edit"><span>${esc(team)}</span>
          <button class="icon-button" data-action="lab-score" data-side="${i}" data-value="-1" ${p.minute === 0 || p.score[i] <= 0 ? "disabled" : ""}>−</button>
          <strong>${p.score[i]}</strong>
          <button class="icon-button" data-action="lab-score" data-side="${i}" data-value="1" ${p.minute === 0 || p.score[i] >= 10 ? "disabled" : ""}>+</button>
        </div>`,
      )
      .join("")}
    <p class="subtle">Starting red-card scenario</p>
    ${segments(["None", "Home red", "Away red"], p.red, "lab-red")}
    <p class="subtle">Immediate pressure</p>
    ${segments(["Home", "Balanced", "Away"], p.pulse, "lab-pulse")}
    ${[f.home, f.away]
      .map(
        (team, i) => `<p class="subtle">${esc(team)} · scoring rate</p>
        <div class="lab-pair">${segments(["−25%", "Model", "+25%"], p.pace[i], "lab-pace", `data-side="${i}"`)}</div>`,
      )
      .join("")}
    <p class="subtle">Late fatigue · both teams</p>
    ${segments(["Fresh", "Forecast", "Heavy"], p.load, "lab-load")}
    <button class="button" data-action="lab-reset">Reset scenario</button>
    <p class="subtle">Simulation runs</p>
    ${segments(["2k", "10k", "50k", "100k"], p.depth, "lab-depth")}
    ${
      result
        ? `${resultRow("1  /  X  /  2", result.results)}${resultRow("Next · 1 / none / 2", result.first)}<p class="note">Over 2.5 · ${pct(result.over)} Both score · ${pct(result.both)}</p><p class="note">Win after trailing from this point · home ${pct(result.comeBack[0])}, away ${pct(result.comeBack[1])}</p>`
        : `<p class="note">${lab.pending ? "Simulating…" : "Run the scenario to see conditional probabilities."}</p>`
    }
  </section>
  ${
    similar.length
      ? `<section class="panel pad"><h2>Similar situations</h2><p class="note">Closest historical matchups by pre-match strength, form, recovery and venue. Results are shown for context.</p>${similar
          .map(
            (s) =>
              `<div class="between"><span><strong>${esc(s.home)} v ${esc(s.away)}</strong><br><span class="subtle">${s.day * DAY ? new Date(s.day * DAY).toISOString().slice(0, 10) : ""}</span></span><strong class="mint">${s.score.join(" – ")}</strong></div>`,
          )
          .join("")}</section>`
      : ""
  }`;
}

function freshFor(game: EventGame) {
  return (
    !!data?.checked[game.at.slice(0, 10)] &&
    state.now - data.checked[game.at.slice(0, 10)] <= 2 * DAY
  );
}
function pinButton(label: string, pick: Pick | undefined, active: boolean) {
  if (!pick) return "";
  return `<button class="pin ${active ? "active" : ""}" data-action="pin-event" data-game="${esc(pick.game.id)}" data-label="${esc(label)}">${active ? "✓ In slip · Remove" : state.pinned[pick.game.id] ? "Replace pick" : "+ Add to slip"}<span>${pick.price ? pick.price.toFixed(2) : "Unpriced"}</span></button>`;
}
function marketRowHTML(
  label: string,
  p: number,
  pick: Pick | undefined,
  active: boolean,
  cls = "",
  pinLabel = label,
) {
  return `<div class="market-row ${cls}">
    <span class="name">${esc(label)}</span>
    <span class="price">${pct(p)}</span>
    ${pinButton(pinLabel, pick, active)}
  </div>`;
}
function marketsHTML(target: DetailTarget) {
  const f = targetFixture(target);
  const r = target.forecast;
  const m = r.m;
  const game = target.kind === "game" ? target.game : undefined;
  const choices = game ? eventChoices(game, r, freshFor(game)) : [];
  const find = (label: string) => choices.find((p) => p.label === label);
  const active = game ? state.pinned[game.id] : undefined;
  const option = (label: string, p: number, key = label) =>
    marketRowHTML(label, p, find(key), active === key, "", key);
  const total = state.marketTotal;
  const totalLine = total + 0.5;
  const handicap = state.marketHandicap;
  const spread = handicap - 2.5;
  const lines = [0, 1, 2, 3, 4];
  const scorerRows = r.sides
    .filter((s) => s.candidates.length)
    .map(
      ({ team, candidates }) =>
        `<h3>${esc(team)}</h3>${candidates
          .map((p) =>
            option(
              p.name,
              scorer(p, team === f.home ? m.home : m.away),
              team + " · " + p.name + " to score",
            ),
          )
          .join("")}`,
    )
    .join("");
  const quotes = game?.quotes?.length
    ? game.quotes
        .map((q) => ({ ...selection(game, m, q), quote: q }))
        .sort((a, b) => b.probability - a.probability)
        .map(
          (q) =>
            `<div class="market-row"><span class="name">${esc(q.label)}</span><span class="subtle mono">model ${pct(q.probability)} · price ${q.quote.price.toFixed(2)}</span></div>`,
        )
        .join("")
    : "";
  return `${
    game && Date.parse(game.at) > state.now
      ? `<section class="panel pad"><h2>Add to bet slip</h2><p class="note">One event per match. A new choice replaces the previous one. Unpriced picks are forecast only. Review · ${esc(r.decision)}</p>${active ? `<button class="button" data-action="view" data-view="slip">View bet slip →</button>` : ""}</section>`
      : ""
  }
  <section class="panel pad"><h2>Match result</h2>
    ${option(f.home + " to win", m.result[0])}
    ${option("Draw", m.result[1])}
    ${option(f.away + " to win", m.result[2])}
  </section>
  <section class="panel pad"><h2>Total goals</h2>
    <div class="segmented">${lines.map((i) => `<button data-action="market-total" data-value="${i}" class="${i === total ? "active" : ""}">${number(i + 0.5, 1)}</button>`).join("")}</div>
    ${option("Over " + totalLine.toFixed(1) + " goals", m.goals[total])}
    ${option("Under " + totalLine.toFixed(1) + " goals", 1 - m.goals[total])}
  </section>
  <section class="panel pad"><h2>Both teams to score</h2>
    ${option("Both to score · Yes", m.both, "Both to score · Yes")}
    ${option("Both to score · No", 1 - m.both, "Both to score · No")}
  </section>
  <section class="panel pad"><h2>Asian handicap · home ${signed(spread)}</h2><p class="note">Select the home team's handicap.</p>
    <div class="segmented">${lines.map((i) => `<button data-action="market-handicap" data-value="${i}" class="${i === handicap ? "active" : ""}">${signed(i - 2.5)}</button>`).join("")}</div>
    ${option(f.home + " " + (spread > 0 ? "+" : "") + spread + " handicap", m.margin[handicap])}
    ${option(f.away + " " + (spread < 0 ? "+" : "") + -spread + " handicap", 1 - m.margin[handicap])}
  </section>
  ${scorerRows ? `<section class="panel pad"><h2>Anytime scorer estimates</h2>${scorerRows}<p class="note">Experimental. Assumes the player appears; based on shrunken goals per appearance.</p></section>` : ""}
  <section class="panel pad"><h2>2UP · early payout</h2><p class="note">Win at full time or lead by two goals at any point. Experimental, settlement rules vary.</p>
    ${option(f.home + " · 2UP", m.early[0], f.home + " · 2UP")}
    <p class="note">Chance of a two-goal lead alone · ${pct(m.lead[0])}</p>
    ${option(f.away + " · 2UP", m.early[1], f.away + " · 2UP")}
    <p class="note">Chance of a two-goal lead alone · ${pct(m.lead[1])}</p>
  </section>
  <section class="panel pad"><h2>Most likely scores</h2>
    ${m.scores.map((s) => option("Score " + s.x + "–" + s.y, s.p)).join("")}
  </section>
  ${quotes ? `<section class="panel pad"><h2>Provider prices</h2>${quotes}<p class="note">DraftKings prices shown when supplied by the schedule feed. The app does not place bets.</p></section>` : ""}
  <p class="note">Probabilities are rounded independently. No outcome is guaranteed.</p>`;
}

function matchDetailHTML(target: DetailTarget) {
  const f = targetFixture(target);
  const r = target.forecast;
  const game = target.kind === "game" ? target.game : undefined;
  const league = data?.leagues[f.league];
  const fav = game ? state.favorites.has(game.id) : false;
  const started = f.at ? Date.parse(f.at) <= state.now : false;
  return `<section class="panel pad hero">
    <div class="between">
      <div><p class="eyebrow">${esc(f.tournament || league?.name || "Match forecast")}</p>
      <h2 style="margin:0">${esc(f.home)} <span class="subtle">vs</span> ${esc(f.away)}</h2>
      <p class="subtle" style="margin:6px 0 0">${esc([f.tournament, league?.name].filter(Boolean).join(" · ") || "Match forecast")} · ${f.at ? dayLabel(f.at) + " " + timeLabel(f.at) : "Hypothetical fixture"}</p></div>
      ${game ? `<button class="icon-button" data-action="favorite" data-game="${esc(game.id)}">${fav ? "★ Saved" : "☆ Save"}</button>` : ""}
    </div>
    <div class="detail-hero">
      <div class="detail-teams">
        <div class="detail-team">${teamMark(f.home)}<span class="detail-team-name team-name">${esc(f.home)}</span></div>
        <div class="detail-team">${teamMark(f.away)}<span class="detail-team-name team-name">${esc(f.away)}</span></div>
      </div>
      <div class="scoreline">
        ${bar("1 · " + f.home, r.m.result[0], "prob-home")}
        ${bar("X · Draw", r.m.result[1], "prob-draw")}
        ${bar("2 · " + f.away, r.m.result[2], "prob-away")}
      </div>
    </div>
    <div class="result-grid" style="margin-top:18px">
      <div class="metric"><strong class="mono">${pct(r.m.result[0])}</strong><span class="subtle">${esc(f.home)} win</span></div>
      <div class="metric"><strong class="mono">${pct(r.m.result[1])}</strong><span class="subtle">Draw</span></div>
      <div class="metric"><strong class="mono">${pct(r.m.result[2])}</strong><span class="subtle">${esc(f.away)} win</span></div>
    </div>
    <div class="grid-3" style="margin-top:12px">
      <div class="metric"><strong class="mono">${number(r.m.home)}</strong><span class="subtle">${esc(f.home)} xG</span></div>
      <div class="metric"><strong class="mono">${number(r.m.away)}</strong><span class="subtle">${esc(f.away)} xG</span></div>
      <div class="metric"><strong class="mono">${r.risk === undefined ? "—" : pct(r.risk)}</strong><span class="subtle">Specialist risk</span></div>
    </div>
    <div class="between" style="margin-top:16px">${badge(r.decision, r.warnings)}<span class="subtle" style="font-size:12px">${f.at ? (started ? "Past kickoff · estimates use current ratings" : "") : "Hypothetical"} · calculated in this browser</span></div>
  </section>
  <div class="segmented">${["Review", "Teams", "Simulate", "Markets"]
    .map(
      (label, i) =>
        `<button data-action="match-tab" data-value="${i}" class="${i === state.matchTab ? "active" : ""}">${label}</button>`,
    )
    .join("")}</div>
  ${
    state.matchTab === 0
      ? reviewHTML(target) + attackHTML(target)
      : state.matchTab === 1
        ? teamsHTML(target)
        : state.matchTab === 2
          ? labHTML(target)
          : marketsHTML(target)
  }`;
}
function renderMatchDetail() {
  const host = document.getElementById("match-detail");
  if (!host || !data) return;
  const games = filteredGames();
  const selected = games.find((g) => g.id === state.selected) ?? games[0];
  if (selected) {
    state.selected = selected.id;
    const forecast = safeForecast(selected);
    if (forecast) {
      host.innerHTML = matchDetailHTML({
        kind: "game",
        game: selected,
        forecast,
      });
      enrichGame(selected);
      return;
    }
  }
  host.innerHTML = `<div class="empty">Select a fixture to calculate its forecast.</div>`;
}
function renderMatches() {
  const view = document.getElementById("view");
  if (!view || !data) return;
  view.innerHTML = `<div class="layout"><div class="stack"><div id="controls">${renderControls()}</div><section class="panel pad"><div class="between" style="margin-bottom:12px"><h2 style="margin:0">Fixtures</h2><span class="subtle" id="list-count"></span></div><div id="game-list" class="list"></div></section></div><aside class="detail" id="match-detail"></aside></div>`;
  renderList();
  renderMatchDetail();
}

function slipSettings() {
  const s = state.slip;
  return criteria(s.min, s.max, s.count);
}
function slipDays() {
  const days = scheduleDays();
  const from = days.includes(state.slip.range[0])
    ? state.slip.range[0]
    : days[0];
  const through = state.slip.range[1] >= from ? state.slip.range[1] : from;
  return { days, from, through };
}
function renderSlip() {
  const view = document.getElementById("view");
  if (!view || !data) return;
  const { days, from, through } = slipDays();
  const settings = slipSettings();
  const built = state.slip.built;
  const filter = built?.filter;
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
  const content = ranked ? slipResults(ranked, filter!, built!.at) : "";
  const stamp = Math.min(
    ...data.context.games
      .filter((g) => g.quotes?.length && Date.parse(g.at) > state.now)
      .map((g) => data!.checked[g.at.slice(0, 10)] ?? Infinity),
  );
  view.innerHTML = `<div class="layout" style="grid-template-columns:1fr">
    <section class="panel pad">
      <div class="between"><div><p class="eyebrow">Bet slip</p><h2 style="margin:0">Decimal odds per pick</h2></div><span class="badge publish">Local</span></div>
      <div class="price-grid">
        <label class="field">Minimum<input id="slip-min" type="text" inputmode="decimal" value="${esc(state.slip.min)}" placeholder="1.50"></label>
        <label class="field">Maximum<input id="slip-max" type="text" inputmode="decimal" value="${esc(state.slip.max)}" placeholder="2.00"></label>
        <label class="field">Automatic matches<input id="slip-count" type="number" min="1" value="${state.slip.count}"></label>
      </div>
      ${state.slip.attempted && !settings ? `<p class="note warn">Enter odds from 1.01 to 1000 with up to two decimals. Minimum cannot exceed maximum, and matches must be a whole number of at least one.</p>` : ""}
      <button class="button wide" data-action="slip-range">${state.slip.range.length ? shortDay(from) + (through !== from ? " – " + shortDay(through) : "") : "Today"} · Date range</button>
      ${
        state.slip.rangeOpen
          ? `<div class="day-chips">${days.map((d) => `<button data-action="slip-day" data-day="${d}" class="${d >= from && d <= through ? "active" : ""}">${shortDay(d)}</button>`).join("")}</div>
        <div class="between"><button class="button" data-action="slip-today">Today only</button><button class="button" data-action="slip-all">Next 21 days</button></div>
        <p class="note">Choose the first and last day. Tap the same day twice for one date.</p>`
          : ""
      }
      <button class="check" data-action="slip-major"><span class="box">${state.slip.major ? "☑" : "☐"}</span> Prioritize major games and teams</button>
      ${state.slip.major ? `<p class="note">Major tournaments and leading teams first. Reconsider, Wait and Abstain are excluded.</p>` : ""}
      <button class="button primary wide" data-action="build-slip">${built ? "Rebuild slip" : "Build slip"}</button>
      <div class="between"><div><p class="subtle">DraftKings via ESPN</p><p class="note">${Number.isFinite(stamp) ? "As of " + new Date(stamp).toLocaleString() : "No cached prices"}</p></div><button class="button" data-action="refresh-prices">Refresh prices</button></div>
      ${state.warning ? `<p class="note warn">${esc(state.warning)}</p>` : ""}
    </section>
    <button class="button" data-action="view" data-view="matches">+ Find a match to add</button>
    <p class="note">Pin a specific event from Matches → Markets. Pinned events stay in your slip outside the automatic filters and replace any pick for the same game.</p>
    ${content}
  </div>`;
}
function slipRow(pick: Pick, index: number, selected: boolean, swaps: Pick[]) {
  const g = pick.game;
  return `<section class="slip-row ${selected ? "selected" : ""}">
    <button class="slip-game" data-action="select-game" data-game="${esc(g.id)}"><span class="subtle">#${index + 1}</span><span>${teamMark(g.home)}${teamMark(g.away)}</span><span class="slip-teams"><strong>${esc(g.home)} v ${esc(g.away)}</strong><em>${esc(dayLabel(g.at))} · ${esc(timeLabel(g.at))}</em></span></button>
    <button class="slip-pick" data-action="slip-toggle" data-id="${esc(g.id)}">
      <span class="pick-check">${selected ? "✓" : "+"}</span>
      <span class="slip-label"><strong>${esc(pick.label)}</strong><em>${pick.pinned ? "Manual · " : ""}${pick.major ? "Major · " : ""}${pct(pick.probability)} · ${esc(pick.decision ?? "")} ${pick.reason ? "· " + esc(pick.reason) : ""}</em></span>
      <strong>${pick.price ? pick.price.toFixed(2) : "—"}</strong>
    </button>
    ${swaps.length ? `<div class="swap-list"><p class="subtle">Which pick should this replace?</p>${swaps.map((s) => `<button class="swap-row" data-action="slip-swap" data-id="${esc(g.id)}" data-replace="${esc(s.game.id)}"><span><strong>${esc(s.game.home)} v ${esc(s.game.away)}</strong><em>${esc(s.label)} · ${s.price ? s.price.toFixed(2) : "—"}</em></span>⇄</button>`).join("")}</div>` : ""}
  </section>`;
}
function slipResults(
  ranked: ReturnType<typeof rank>,
  filter: Criteria,
  at: number,
) {
  const { pins, top, priced, eligible } = ranked;
  const limit = Math.min(filter.count, top.length);
  const automatic = top.slice(0, limit).map((p) => p.game.id);
  const chosen = state.slip.chosen ?? automatic;
  const picks = top.filter((p) => chosen.includes(p.game.id));
  const full = picks.length >= limit && limit < top.length + 1;
  const all = [...pins, ...picks];
  const assessment = assess(all);
  const combined = all.reduce((n, p) => n * p.price, 1);
  const missing = Object.entries(state.pinned).filter(
    ([id]) => !pins.some((p) => p.game.id === id),
  );
  const stamp = Math.min(
    ...[...top, ...pins.filter((p) => p.price)].map(
      (p) => data!.checked[p.game.at.slice(0, 10)] ?? Infinity,
    ),
  );
  const showSlip = state.slip.showSlip;
  const rows = top
    .map((p, i) => {
      const active = chosen.includes(p.game.id);
      if (showSlip ? !active : i >= state.slip.limit && !active) return "";
      return slipRow(
        p,
        i,
        active,
        state.slip.swap === p.game.id && full ? picks : [],
      );
    })
    .join("");
  return `${
    missing.length
      ? missing
          .map(
            ([id, label]) =>
              `<button class="slip-row missing" data-action="pin-event" data-game="${esc(id)}" data-label=""><strong>${esc(label)} · Unavailable, excluded</strong><span class="subtle">Tap to remove this event</span></button>`,
          )
          .join("")
      : ""
  }
  ${
    !eligible
      ? `<section class="panel pad"><h2>${priced ? "Not enough matches" : "No recent prices"}</h2><p class="note">Found ${eligible} of ${filter.count} automatic picks. Widen your date or odds range, refresh prices or choose fewer matches.</p></section>`
      : ""
  }
  ${
    eligible && eligible < filter.count
      ? `<section class="panel pad"><p class="note">Only ${eligible} eligible matches in this range. Raise the match count, widen the odds or date range, or refresh prices.</p></section>`
      : ""
  }
  ${
    assessment
      ? `<section class="panel pad slip-summary">
        <div class="between"><div><p class="eyebrow">Your slip</p><h2 style="margin:0">${filter.count ? picks.length + (pins.length ? " + " + pins.length + " pinned" : "") : "Manual picks"}</h2></div><div class="combined"><span class="subtle">Combined odds</span><strong>${combined && Number.isFinite(combined) ? (combined >= 1e7 ? combined.toExponential(2) : combined.toFixed(2)) : "—"}</strong></div></div>
        <h3>${esc(assessment.verdict)}</h3>
        <p class="note">All ${all.length} to land · ${pct(assessment.chance)} forecast${assessment.comparison !== undefined ? " · " + pct(assessment.comparison) + " form model" : ""}. Assumes independent games.</p>
        <p class="note">Weakest · ${esc(assessment.weakest.game.home)} v ${esc(assessment.weakest.game.away)} · ${esc(assessment.weakest.label)} (${pct(assessment.weakest.probability)})</p>
        ${assessment.repeated.length ? `<p class="note">Repeated teams · ${esc(assessment.repeated.join(", "))}. Shared form and availability can link these outcomes.</p>` : ""}
        ${assessment.disputed.map((p) => `<p class="note">${esc(p.label)} · ${pct(p.probability)} forecast vs ${pct(p.alternative!)} form model</p>`).join("")}
        ${assessment.risky.length ? `<p class="note">Check ${esc(assessment.risky.map((p) => p.game.home + " v " + p.game.away + " · " + p.decision).join(", "))} before relying on the estimate.</p>` : ""}
        ${!combined ? `<p class="note">Combined odds unavailable for unpriced events.</p>` : ""}
      </section>`
      : ""
  }
  ${pins.map((p, i) => slipRow(p, i, true, [])).join("")}
  ${
    top.length
      ? `<div class="segmented"><button data-action="slip-view" data-value="top" class="${!showSlip ? "active" : ""}">Top ${top.length}</button><button data-action="slip-view" data-value="slip" class="${showSlip ? "active" : ""}">My slip (${all.length})</button></div>
    ${showSlip && !all.length ? `<p class="note">Select picks from the ranked matches to fill your slip.</p>` : ""}
    ${rows}
    ${!showSlip && top.length > state.slip.limit ? `<button class="button wide" data-action="slip-more">Show more matches</button>` : ""}
    <p class="note">Oldest price check · ${Number.isFinite(stamp) ? new Date(stamp).toLocaleString() : "unknown"}. Prices can change. Combined odds multiply the selected prices. No wager is placed.</p>`
      : `<section class="panel pad"><h2>How picks are ranked</h2><p class="note">Vision checks match results, goal totals and handicaps against your range. Wait and Abstain decisions are excluded. For each match, the builder ranks picks by the lower of the main and form estimates when both exist. Reconsider picks come last.</p><p class="note">Prices are snapshots and may change. The slip is a forecast only.</p></section>`
  }`;
}

function renderMatchup() {
  const view = document.getElementById("view");
  if (!view || !data) return;
  const leagues = Object.entries(data.leagues).sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );
  const teams = Object.keys(
    data.leagues[state.custom.league]?.teams ?? {},
  ).sort((a, b) => a.localeCompare(b));
  if (teams.length) {
    if (!state.custom.home || !teams.includes(state.custom.home))
      state.custom.home = teams[0];
    if (!state.custom.away || state.custom.away === state.custom.home)
      state.custom.away =
        teams.find((t) => t !== state.custom.home) ?? teams[1];
  }
  const forecast = matchupForecast();
  view.innerHTML = `<div class="layout" style="grid-template-columns:1fr">
    <section class="panel pad">
      <p class="eyebrow">Matchup lab</p><h2>Forecast any covered matchup</h2>
      <p class="subtle">The same local model calculates ratings, form context, warnings, momentum and markets. No server-side prediction API is used.</p>
      <div class="matchup-form">
        <label class="field">Competition<select id="custom-league">${leagues.map(([code, league]) => `<option value="${esc(code)}" ${state.custom.league === code ? "selected" : ""}>${esc(league.name)}</option>`).join("")}</select></label>
        <label class="field">Home team<select id="custom-home">${teams.map((t) => `<option ${state.custom.home === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
        <label class="field">Away team<select id="custom-away">${teams.map((t) => `<option ${state.custom.away === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
        <label class="check"><input id="custom-neutral" type="checkbox" ${state.custom.neutral ? "checked" : ""}> Neutral venue</label>
        <button class="button primary" data-action="run-matchup">Run model</button>
      </div>
      <p class="note">Hypothetical match using ratings through ${data.leagues[state.custom.league]?.last}. Includes teams that have since changed divisions.</p>
    </section>
    <div>${forecast && state.matchup ? matchDetailHTML({ kind: "custom", league: state.matchup.league, home: state.matchup.home, away: state.matchup.away, neutral: state.matchup.neutral, forecast }) : `<div class="empty">Choose a competition and two teams, then run the browser model.</div>`}</div>
  </div>`;
}

function renderHistory() {
  const view = document.getElementById("view");
  if (!view || !data) return;
  const pools = Object.keys(benchmark) as (keyof typeof benchmark)[];
  const stats = benchmark[state.historyPool];
  const labels: Record<string, string> = {
    base: "Team ratings",
    blend: "Ratings & form blend",
    deployed: "Deployed model",
    trees: "Boosted trees",
    form: "Form specialist",
    selected: "Shortlist selection",
  };
  view.innerHTML = `<div class="layout" style="grid-template-columns:1fr">
    <section class="panel pad">
      <p class="eyebrow">History</p><h2>Model benchmarks</h2>
      <p class="subtle">Monthly walk-forward evaluation from August 2025. The table excludes live availability, lineup, news and weather effects, which require prospective evaluation. Lower log loss and Brier scores are better.</p>
      <div class="segmented">${pools.map((p) => `<button data-action="history-pool" data-value="${p}" class="${p === state.historyPool ? "active" : ""}">${p === "INT" ? "National teams" : p === "CLUB" ? "International clubs" : "Domestic"}</button>`).join("")}</div>
      <div class="table-wrap"><table><thead><tr><th>Model</th><th>Matches</th><th>1X2</th><th>Log loss</th><th>Brier</th></tr></thead><tbody>
        ${Object.entries(stats)
          .map(
            ([key, v]) =>
              `<tr><td>${labels[key] ?? key}</td><td>${v.n.toLocaleString()}</td><td>${(v.accuracy * 100).toFixed(1)}%</td><td>${v.logLoss.toFixed(4)}</td><td>${v.brier.toFixed(4)}</td></tr>`,
          )
          .join("")}
      </tbody></table></div>
      <p class="note">Release ${data.asOf} · v0.4.0 · ${data.trainingRows.toLocaleString()} training results bundled. Probabilities are estimates, not guarantees.</p>
    </section>
  </div>`;
}

function storageEstimate() {
  let total = 0;
  const parts: [string, number][] = [];
  for (const key of [
    "pv-favorites",
    "pv-changes",
    "pv-pinned",
    "pv-checked",
    "pv-appearance",
    "pv-material",
  ]) {
    const value = localStorage.getItem(key) ?? "";
    parts.push([key, value.length]);
    total += value.length;
  }
  return { total, parts };
}
function renderSettings() {
  const view = document.getElementById("view");
  if (!view || !data) return;
  const { total, parts } = storageEstimate();
  const teams = Object.values(data.leagues).reduce(
    (n, league) => n + Object.keys(league.teams).length,
    0,
  );
  const metrics = data.metrics.all;
  view.innerHTML = `<div class="layout" style="grid-template-columns:1fr">
    <section class="panel pad"><h2>Appearance</h2>
      <div class="segmented">${(["system", "light", "dark"] as const)
        .map(
          (mode) =>
            `<button data-action="appearance" data-value="${mode}" class="${mode === state.appearance ? "active" : ""}">${mode[0].toUpperCase() + mode.slice(1)}</button>`,
        )
        .join("")}</div>
      <button class="check" data-action="material"><span class="box">${state.material ? "☑" : "☐"}</span> Material 3 Expressive</button>
      <p class="note">Use system colors and rounder cards where supported. Other browsers use a teal Material fallback. The interface uses the system font.</p>
    </section>
    <section class="panel pad"><p class="eyebrow">Local storage</p><h2>${total > 1048576 ? (total / 1048576).toFixed(2) + " MB" : Math.ceil(total / 1024) + " KB"}</h2>
      ${parts.map(([k, n]) => `<div class="between"><span class="subtle">${esc(k)}</span><span>${n.toLocaleString()} B</span></div>`).join("")}
      <p class="note">Browser preferences and checked-price timestamps only. The release database is bundled with the app and is not duplicated in storage.</p>
    </section>
    <section class="panel pad"><h2>Offline database</h2>
      ${[
        [
          "Results since January 2016",
          Object.values(data.results).reduce((a, r) => a + r.length, 0),
        ],
        ["Saved matches", state.favorites.size],
        ["Pinned slip events", Object.keys(state.pinned).length],
        ["Manual squad edits", Object.values(state.changes).flat().length],
      ]
        .map(
          ([k, n]) =>
            `<div class="between"><span class="subtle">${k}</span><strong>${Number(n).toLocaleString()}</strong></div>`,
        )
        .join("")}
      <p class="note">Release ${data.asOf} · v0.4.0</p>
    </section>
    <section class="panel pad"><h2>Manage data</h2>
      <button class="button wide" data-action="clear-browser">Clear browser preferences</button>
      <p class="note">Remove saved matches, pinned slip events, squad edits, checked-price timestamps and appearance settings. The bundled model is unchanged.</p>
      <div class="about-grid">
        <div class="about-card"><strong>${Object.keys(data.leagues).length}</strong><span class="subtle">model pools</span></div>
        <div class="about-card"><strong>${teams.toLocaleString()}</strong><span class="subtle">team ratings</span></div>
        <div class="about-card"><strong>${data.trainingRows.toLocaleString()}</strong><span class="subtle">training results</span></div>
        <div class="about-card"><strong>${metrics.n.toLocaleString()}</strong><span class="subtle">holdout matches</span></div>
        <div class="about-card"><strong>${pct(metrics.model.accuracy)}</strong><span class="subtle">holdout 1X2 accuracy</span></div>
        <div class="about-card"><strong>${data.asOf}</strong><span class="subtle">release date</span></div>
      </div>
    </section>
  </div>`;
}

function render() {
  if (!data) return;
  applyTheme();
  app.innerHTML = `<header class="topbar">
    <div class="brand"><div class="mark">PV</div><div><p class="eyebrow">Parisport Vision</p><h1>Browser forecast model</h1></div></div>
    <div class="row"><span class="badge publish">Local inference</span><button class="button" data-action="refresh" ${state.refreshing ? "disabled" : ""}>${state.refreshing ? "Refreshing…" : "Refresh fixtures"}</button></div>
  </header>
  <div class="status" id="status">Release data ${esc(data.asOf)} · ${Object.keys(data.leagues).length} pools ready</div>
  <main id="view"></main>
  <nav class="bottom-nav" aria-label="Sections">
    ${(
      [
        ["matches", "Matches", "M"],
        ["slip", "Bet slip", "S"],
        ["matchup", "Matchup", "U"],
        ["history", "History", "H"],
        ["settings", "Settings", "G"],
      ] as [View, string, string][]
    )
      .map(
        ([view, label, icon]) =>
          `<button data-action="view" data-view="${view}" class="${state.view === view ? "active" : ""}" aria-label="${label}">${navIcon(icon)}<span>${label}</span></button>`,
      )
      .join("")}
  </nav>`;
  if (state.view === "matches") renderMatches();
  else if (state.view === "slip") renderSlip();
  else if (state.view === "matchup") renderMatchup();
  else if (state.view === "history") renderHistory();
  else renderSettings();
}
function navIcon(kind: string) {
  const paths: Record<string, string> = {
    M: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5l3 2.2-1.2 3.8H10.2l-1.2-3.8z"/>',
    S: '<path d="M4 8h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/>',
    U: '<path d="M7 4 3.5 7.5 7 11M3.5 7.5H17m0 0 3.5-3.5M17 7.5 20.5 11M17 20l3.5-3.5M17 20H7m0 0L3.5 16.5M7 20l-3.5-3.5"/>',
    H: '<path d="M5 20v-8m7 8V5m7 15v-5"/>',
    G: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3m0 13v3M2.5 12h3m13 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[kind] ?? ""}</svg>`;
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
      if (state.view === "matches") renderMatchDetail();
      if (state.view === "slip") renderSlip();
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
  setStatus("Refreshing the next 21 days of fixtures and prices");
  const days = utcDays();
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
  forecastCache.clear();
  state.slip.built = undefined;
  state.slip.chosen = undefined;
  state.refreshing = false;
  state.now = Date.now();
  render();
  setStatus(
    missed
      ? `Fixtures refreshed with ${missed} unavailable dates`
      : "Fixtures and prices refreshed from ESPN",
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
  if (!home || !away) {
    state.matchup = {
      league: state.custom.league,
      home: state.custom.home,
      away: state.custom.away,
      neutral: state.custom.neutral,
    };
    state.matchup = undefined;
    renderMatchup();
    setStatus("Enter two teams covered by the selected competition", true);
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
  renderMatchup();
}
function pinEvent(id: string, label?: string) {
  const pinned = { ...state.pinned };
  if (label) pinned[id] = label;
  else delete pinned[id];
  state.pinned = pinned;
  savePreferences();
  if (state.view === "slip") renderSlip();
  if (state.view === "matches") renderMatchDetail();
}
function toggleFavorite(id: string) {
  if (state.favorites.has(id)) state.favorites.delete(id);
  else state.favorites.add(id);
  savePreferences();
  if (state.view === "matches") {
    renderList();
    renderMatchDetail();
  }
}

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const button = target.closest<HTMLElement>("[data-action]");
  if (!button || !data) return;
  const action = button.dataset.action ?? "";
  if (action === "view") {
    state.view = button.dataset.view as View;
    render();
  } else if (action === "mode") {
    state.mode = button.dataset.mode as Mode;
    if (state.mode === "saved") state.day = "all";
    else if (state.day === "all") state.day = scheduleDays()[0];
    state.league = "";
    renderMatches();
  } else if (action === "league") {
    state.league = button.dataset.league ?? "";
    state.mode = "games";
    state.day = scheduleDays()[0];
    state.query = "";
    const input = document.getElementById("search") as HTMLInputElement | null;
    if (input) input.value = "";
    renderMatches();
  } else if (action === "select-game" && button.dataset.game) {
    state.selected = button.dataset.game;
    state.matchTab = 0;
    state.teamSide = 0;
    state.openPlayer = "";
    state.lab = undefined;
    renderList();
    renderMatchDetail();
  } else if (action === "favorite" && button.dataset.game) {
    toggleFavorite(button.dataset.game);
  } else if (action === "refresh") {
    void refreshFixtures();
  } else if (action === "run-matchup") {
    runMatchup();
  } else if (action === "market-total" || action === "market-handicap") {
    const value = Number(button.dataset.value);
    if (action === "market-total") state.marketTotal = value;
    else state.marketHandicap = value;
    renderMatchDetail();
  } else if (action === "match-tab") {
    state.matchTab = Number(button.dataset.value);
    state.lab = undefined;
    renderMatchDetail();
  } else if (action === "team-side") {
    state.teamSide = Number(button.dataset.value);
    state.openPlayer = "";
    renderMatchDetail();
  } else if (action === "player") {
    const name = button.dataset.name ?? "";
    state.openPlayer = state.openPlayer === name ? "" : name;
    renderMatchDetail();
  } else if (action === "pin-event") {
    const id = button.dataset.game ?? "";
    const label = button.dataset.label;
    if (id) {
      if (label) {
        if (state.pinned[id] === label) pinEvent(id);
        else pinEvent(id, label);
      } else pinEvent(id);
    }
  } else if (action === "remove-absence") {
    const key = button.dataset.key;
    const index = Number(button.dataset.index);
    if (key && state.changes[key]) {
      state.changes[key].splice(index, 1);
      if (!state.changes[key].length) delete state.changes[key];
      savePreferences();
      forecastCache.clear();
      if (state.view === "matchup") renderMatchup();
      else renderMatchDetail();
      if (state.view === "slip") renderSlip();
    }
  } else if (action === "lab-minute") {
    const value = Number(button.dataset.value);
    if (state.lab) {
      state.lab = {
        key: state.lab.key,
        params: {
          ...state.lab.params,
          minute: value,
          score: value === 0 ? [0, 0] : state.lab.params.score,
        },
        pending: true,
      };
      const target = currentDetailTarget();
      if (target) {
        void runLab(target);
        renderMatchDetail();
      }
    }
  } else if (action === "lab-step") {
    const delta = Number(button.dataset.value);
    if (state.lab) {
      const minute = Math.max(0, Math.min(90, state.lab.params.minute + delta));
      state.lab = {
        key: state.lab.key,
        params: {
          ...state.lab.params,
          minute,
          score: minute === 0 ? [0, 0] : state.lab.params.score,
        },
        pending: true,
      };
      const target = currentDetailTarget();
      if (target) {
        void runLab(target);
        renderMatchDetail();
      }
    }
  } else if (action === "lab-score") {
    const side = Number(button.dataset.side);
    const delta = Number(button.dataset.value);
    if (state.lab) {
      const score: [number, number] = [...state.lab.params.score];
      score[side] = Math.max(0, Math.min(10, score[side] + delta));
      state.lab = {
        key: state.lab.key,
        params: { ...state.lab.params, score },
        pending: true,
      };
      const target = currentDetailTarget();
      if (target) {
        void runLab(target);
        renderMatchDetail();
      }
    }
  } else if (
    ["lab-red", "lab-pulse", "lab-pace", "lab-load", "lab-depth"].includes(
      action,
    )
  ) {
    const value = Number(button.dataset.value);
    if (state.lab) {
      const side = button.dataset.side;
      const patch: Partial<LabParams> =
        action === "lab-red"
          ? { red: value }
          : action === "lab-pulse"
            ? { pulse: value }
            : action === "lab-load"
              ? { load: value }
              : action === "lab-depth"
                ? { depth: value }
                : {
                    pace: state.lab.params.pace.map((v, i) =>
                      Number(side) === i ? value : v,
                    ) as [number, number],
                  };
      state.lab = {
        key: state.lab.key,
        params: { ...state.lab.params, ...patch },
        pending: true,
      };
      const target = currentDetailTarget();
      if (target) {
        void runLab(target);
        renderMatchDetail();
      }
    }
  } else if (action === "lab-reset") {
    if (state.lab) {
      state.lab = { key: state.lab.key, params: defaultLab(), pending: true };
      const target = currentDetailTarget();
      if (target) {
        void runLab(target);
        renderMatchDetail();
      }
    }
  } else if (action === "history-pool") {
    state.historyPool = button.dataset.value as keyof typeof benchmark;
    renderHistory();
  } else if (action === "appearance") {
    state.appearance = button.dataset.value as Appearance;
    savePreferences();
    renderSettings();
  } else if (action === "material") {
    state.material = !state.material;
    savePreferences();
    renderSettings();
  } else if (action === "clear-browser") {
    for (const key of [
      "pv-favorites",
      "pv-changes",
      "pv-pinned",
      "pv-checked",
      "pv-appearance",
      "pv-material",
    ])
      localStorage.removeItem(key);
    location.reload();
  } else if (action === "build-slip") {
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
        at: Date.now(),
      };
      state.slip.chosen = undefined;
      state.slip.swap = "";
      state.slip.showSlip = false;
      state.slip.limit = 40;
      state.now = Date.now();
      renderSlip();
    } else renderSlip();
  } else if (action === "refresh-prices") {
    state.slip.built = undefined;
    state.slip.chosen = undefined;
    void refreshFixtures();
    if (state.view !== "matches") render();
  } else if (action === "slip-range") {
    state.slip.rangeOpen = !state.slip.rangeOpen;
    renderSlip();
  } else if (action === "slip-day") {
    const day = button.dataset.day ?? "";
    const range = state.slip.range;
    if (range.length === 1 && range[0] <= day) {
      state.slip.range = [range[0], day];
      state.slip.rangeOpen = false;
    } else state.slip.range = [day];
    state.slip.built = undefined;
    state.slip.chosen = undefined;
    renderSlip();
  } else if (action === "slip-today") {
    state.slip.range = [];
    state.slip.rangeOpen = false;
    state.slip.built = undefined;
    state.slip.chosen = undefined;
    renderSlip();
  } else if (action === "slip-all") {
    const days = scheduleDays();
    state.slip.range = [days[0], days[20]];
    state.slip.rangeOpen = false;
    state.slip.built = undefined;
    state.slip.chosen = undefined;
    renderSlip();
  } else if (action === "slip-major") {
    state.slip.major = !state.slip.major;
    state.slip.built = undefined;
    state.slip.chosen = undefined;
    renderSlip();
  } else if (action === "slip-view") {
    state.slip.showSlip = button.dataset.value === "slip";
    state.slip.swap = "";
    renderSlip();
  } else if (action === "slip-toggle") {
    const id = button.dataset.id ?? "";
    if (!id || !state.slip.built) return;
    const ranked = rank(
      {
        context: data.context,
        leagues: data.leagues,
        checked: data.checked,
      },
      data.players,
      state.changes,
      { ...state.slip.built.filter, pinned: state.pinned },
      state.slip.built.at,
    );
    const top = ranked.top;
    const limit = Math.min(state.slip.built.filter.count, top.length);
    const automatic = top.slice(0, limit).map((p) => p.game.id);
    const chosen = [...(state.slip.chosen ?? automatic)];
    const picks = top.filter((p) => chosen.includes(p.game.id));
    const full = picks.length >= limit && limit < top.length + 1;
    if (chosen.includes(id)) {
      state.slip.chosen = chosen.filter((x) => x !== id);
      state.slip.swap = "";
    } else if (full) {
      state.slip.swap = state.slip.swap === id ? "" : id;
    } else {
      state.slip.chosen = [...chosen, id];
      state.slip.swap = "";
    }
    renderSlip();
  } else if (action === "slip-swap") {
    const id = button.dataset.id ?? "";
    const replace = button.dataset.replace ?? "";
    if (id && replace && state.slip.built) {
      const ranked = rank(
        {
          context: data.context,
          leagues: data.leagues,
          checked: data.checked,
        },
        data.players,
        state.changes,
        { ...state.slip.built.filter, pinned: state.pinned },
        state.slip.built.at,
      );
      const limit = Math.min(state.slip.built.filter.count, ranked.top.length);
      const automatic = ranked.top.slice(0, limit).map((p) => p.game.id);
      const chosen = (state.slip.chosen ?? automatic).map((x) =>
        x === replace ? id : x,
      );
      state.slip.chosen = chosen;
      state.slip.swap = "";
      renderSlip();
    }
  } else if (action === "slip-more") {
    state.slip.limit += 40;
    renderSlip();
  }
});
function currentDetailTarget(): DetailTarget | undefined {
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
  const game = data?.context.games.find((g) => g.id === state.selected);
  const forecast = game ? safeForecast(game) : undefined;
  return game && forecast ? { kind: "game", game, forecast } : undefined;
}
app.addEventListener("input", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.id === "search") {
    state.query = target.value;
    renderList();
  } else if (target.id === "custom-home" || target.id === "custom-away") {
    /* Selects are used for matchup teams. */
  } else if (target.id === "slip-min") {
    state.slip.min = target.value;
    state.slip.built = undefined;
    state.slip.chosen = undefined;
  } else if (target.id === "slip-max") {
    state.slip.max = target.value;
    state.slip.built = undefined;
    state.slip.chosen = undefined;
  } else if (target.id === "slip-count") {
    state.slip.count = Math.max(1, Math.floor(Number(target.value) || 1));
    state.slip.built = undefined;
    state.slip.chosen = undefined;
  }
});
app.addEventListener("change", (event) => {
  const target = event.target as HTMLInputElement | HTMLSelectElement;
  if (target.id === "day-filter") {
    state.day = target.value;
    renderList();
    renderMatchDetail();
  } else if (target.id === "league-filter") {
    state.league = target.value;
    renderList();
    renderMatchDetail();
  } else if (target.id === "custom-league") {
    state.custom.league = target.value;
    state.custom.home = "";
    state.custom.away = "";
    state.matchup = undefined;
    state.matchTab = 0;
    renderMatchup();
  } else if (target.id === "custom-home") {
    state.custom.home = target.value;
    state.matchup = undefined;
  } else if (target.id === "custom-away") {
    state.custom.away = target.value;
    state.matchup = undefined;
  } else if (
    target.id === "custom-neutral" &&
    target instanceof HTMLInputElement
  ) {
    state.custom.neutral = target.checked;
    state.matchup = undefined;
  } else if (
    target.id === "slip-min" ||
    target.id === "slip-max" ||
    target.id === "slip-count"
  ) {
    if (state.view === "slip") renderSlip();
  }
});
app.addEventListener("submit", (event) => {
  const form = event.target as HTMLFormElement;
  if (form.id !== "absence-form" || !data) return;
  event.preventDefault();
  const key = form.dataset.key;
  if (!key) return;
  const formData = new FormData(form);
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const absence: Absence = {
    team: String(formData.get("team") ?? ""),
    name,
    reason: String(formData.get("reason") ?? "Manual update"),
    defender: formData.get("defender") === "on",
    available: String(formData.get("reason") ?? "") === "Available",
  };
  const list = (state.changes[key] ?? []).filter(
    (c) => c.team !== absence.team || !sameName(c.name, absence.name),
  );
  state.changes[key] = [...list, absence];
  savePreferences();
  forecastCache.clear();
  form.reset();
  if (state.view === "matchup") renderMatchup();
  else renderMatchDetail();
  if (state.view === "slip") renderSlip();
});

function showLoading() {
  app.innerHTML = `<main class="loading"><div class="loading-card"><div class="mark" style="margin:0 auto 18px">PV</div><p class="eyebrow">Parisport Vision</p><h1>Loading the local model</h1><p class="subtle">Fitting ratings and specialists in your browser. The first load can take a few seconds.</p><div class="progress"><i></i></div><p class="note" id="load-message">Reading the release pack</p></div></main>`;
}
function showError(error: unknown) {
  app.innerHTML = `<main class="loading"><div class="loading-card"><h1>Model failed to load</h1><p class="subtle">${esc(error instanceof Error ? error.message : error)}</p><button class="button primary" onclick="location.reload()">Try again</button></div></main>`;
}

loadPreferences();
applyTheme();
showLoading();
try {
  data = await loadModel((message) => {
    const el = document.getElementById("load-message");
    if (el) el.textContent = message;
  });
  restoreChecked();
  state.day = scheduleDays()[0];
  render();
  setInterval(() => {
    state.now = Date.now();
    if (state.view === "matches") {
      renderList();
      renderMatchDetail();
    } else if (state.view === "slip") renderSlip();
  }, 60000);
} catch (error) {
  showError(error);
}
