import { useEffect, useState } from "react";
import benchmark from "@vision/model/benchmark.json";
import { assess, type Criteria, type Pick } from "@vision/model/slip";
import type { EventGame } from "@vision/model/feeds";
import { loadModel, type Forecast, type ModelData } from "./model";
import {
  state,
  getData,
  setData,
  notify,
  useStoreVersion,
  loadPreferences,
  applyTheme,
  restoreChecked,
  refreshFixtures,
  leagueName,
  competitionLabel,
  eligibleGames,
  forecastsFor,
  filteredGames,
  slipModel,
  scheduleDays,
  toggleFavorite,
  selectGame,
  setMode,
  openLeague,
  pinEvent,
  runMatchup,
  matchupForecast,
  detailTarget,
  buildSlip,
  slipPickDay,
  slipToday,
  slipAll,
  slipToggleMajor,
  slipShowSlip,
  slipMore,
  slipToggle,
  slipSwap,
  slipFilterChanged,
  setAppearance,
  toggleMaterial,
  clearBrowserData,
  type Mode,
} from "./store";
import { pct, number, dayLabel, shortDay, timeLabel, flags } from "./util";
import {
  Button,
  Panel,
  Badge,
  Segmented,
  ModeTabs,
  Field,
  CheckButton,
  Input,
  Select,
  Progress,
} from "./components/ui";
import { TeamMark, DecisionBadge, ProbabilityStack } from "./components/bits";
import { MatchDetail } from "./components/MatchDetail";

const navIcons: Record<string, string> = {
  M: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5l3 2.2-1.2 3.8H10.2l-1.2-3.8z"/>',
  S: '<path d="M4 8h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z"/>',
  U: '<path d="M7 4 3.5 7.5 7 11M3.5 7.5H17m0 0 3.5-3.5M17 7.5 20.5 11M17 20l3.5-3.5M17 20H7m0 0L3.5 16.5M7 20l-3.5-3.5"/>',
  H: '<path d="M5 20v-8m7 8V5m7 15v-5"/>',
  G: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3m0 13v3M2.5 12h3m13 0h3M5 5l2 2m10 10 2 2m0-14-2 2M7 17l-2 2"/>',
};
function NavIcon({ kind }: { kind: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: navIcons[kind] ?? "" }}
    />
  );
}

function GameCard({
  game,
  forecast,
}: {
  game: EventGame;
  forecast: Forecast | undefined;
}) {
  const selected = game.id === state.selected;
  const started = Date.parse(game.at) <= state.now;
  const alert = forecast?.warnings.find((w) => w.level !== "Info");
  const fav = state.favorites.has(game.id);
  const p = forecast?.m.result;
  return (
    <div className={`game ${selected ? "selected" : ""}`}>
      <button
        className="fav"
        onClick={(event) => {
          event.stopPropagation();
          toggleFavorite(game.id);
        }}
        aria-label={`${fav ? "Unsave" : "Save"} ${game.home} vs ${game.away}`}
      >
        {fav ? "★" : "☆"}
      </button>
      <button className="game-open" onClick={() => selectGame(game.id)}>
        <span className="game-top">
          <span>
            {dayLabel(game.at)} · {timeLabel(game.at)}
          </span>
          {started ? (
            <span className="badge watch">
              {game.score ? "FT " + game.score.join("–") : "Started"}
            </span>
          ) : forecast ? (
            <DecisionBadge
              decision={forecast.decision}
              warnings={forecast.warnings}
            />
          ) : (
            <span className="badge">{competitionLabel(game)}</span>
          )}
        </span>
        <span className="teams">
          <span className="team-line">
            <TeamMark name={game.home} />
            <span className="team-name">{game.home}</span>
          </span>
          <span className="team-line">
            <TeamMark name={game.away} />
            <span className="team-name">{game.away}</span>
          </span>
        </span>
        {p ? (
          <>
            <ProbabilityStack result={p} />
            <span className="between subtle" style={{ fontSize: 12 }}>
              <span>1X2</span>
              <span className="mono">
                {pct(p[0])} · {pct(p[1])} · {pct(p[2])}
              </span>
            </span>
            <span className="subtle" style={{ fontSize: 12 }}>
              {alert?.title ??
                `${number(forecast!.m.home)} – ${number(forecast!.m.away)} expected goals`}
            </span>
          </>
        ) : (
          <span className="subtle" style={{ fontSize: 12 }}>
            {competitionLabel(game)}
          </span>
        )}
        {game.quotes?.length ? (
          <span className="subtle mono" style={{ fontSize: 11 }}>
            Market {game.quotes.map((q) => q.price.toFixed(2)).join(" / ")}
          </span>
        ) : null}
      </button>
    </div>
  );
}

function Matches() {
  useStoreVersion();
  const data = getData();
  const directory = state.mode === "leagues" && !state.query.trim();
  const games = directory ? eligibleGames() : filteredGames();
  const forecasts = directory ? new Map() : forecastsFor(games);
  const detailGames = filteredGames();
  const selectedGame = detailGames.find((g) => g.id === state.selected) ?? detailGames[0];
  useEffect(() => {
    if (selectedGame && state.selected !== selectedGame.id) {
      state.selected = selectedGame.id;
      notify();
    }
  }, [selectedGame?.id, state.selected]);
  if (!data) return null;
  const days = scheduleDays();
  const leagues = Object.entries(data.leagues).sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );
  const modes: [Mode, string][] = [
    ["games", "Games"],
    ["leagues", "Leagues"],
    ["warnings", "Warnings"],
    ["shortlist", "Shortlist"],
    ["saved", "Saved"],
  ];
  const target = detailTarget();
  return (
    <div className="layout">
      <div className="stack">
        <Panel>
          <div className="controls">
            <label className="search">
              <span aria-hidden="true">⌕</span>
              <Input
                type="text"
                placeholder="Search teams, leagues or tournaments"
                value={state.query}
                onChange={(event) => {
                  state.query = event.target.value;
                  notify();
                }}
              />
            </label>
            <ModeTabs
              tabs={modes.map(([key, label]) => [key, label] as [string, string])}
              value={state.mode}
              onChange={(value) => setMode(value as Mode)}
            />
            <div className="control-grid">
              <Field label="Date">
                <Select
                  value={state.day}
                  onChange={(event) => {
                    state.day = event.target.value;
                    notify();
                  }}
                >
                  {days.map((d) => (
                    <option key={d} value={d}>
                      {shortDay(d)}
                    </option>
                  ))}
                  <option value="all">All 21 days</option>
                </Select>
              </Field>
              <Field label="Competition">
                <Select
                  value={state.league}
                  onChange={(event) => {
                    state.league = event.target.value;
                    notify();
                  }}
                >
                  <option value="">All competitions</option>
                  {leagues.map(([code, league]) => (
                    <option key={code} value={code}>
                      {league.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          </div>
        </Panel>
        <Panel>
          <div className="between" style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Fixtures</h2>
            <span className="subtle">
              {directory
                ? Object.keys(data.leagues).length + " competitions"
                : games.length + " matches"}
            </span>
          </div>
          <div className="list">
            {directory ? (
              leagues.map(([code, league]) => {
                const rows = games.filter((g) => g.league === code);
                if (!rows.length) return null;
                return (
                  <button
                    key={code}
                    className="league-card"
                    onClick={() => openLeague(code)}
                  >
                    <span className="league-flag">
                      {flags[code]?.[0] ?? "•"}
                    </span>
                    <span className="league-name">{league.name}</span>
                    <span className="subtle">
                      {[
                        ...new Set(
                          rows.map(
                            (g) =>
                              g.tournament || flags[code]?.[1] || league.name,
                          ),
                        ),
                      ].join(" · ")}
                    </span>
                    <strong>{rows.length}</strong>
                  </button>
                );
              })
            ) : games.length ? (
              [...new Set(games.map((g) => g.league))]
                .sort((a, b) => leagueName(a).localeCompare(leagueName(b)))
                .map((code) => {
                  const rows = games.filter((g) => g.league === code);
                  return (
                    <section className="league-group" key={code}>
                      <header>
                        <strong>{leagueName(code)}</strong>
                        <span className="subtle">{rows.length}</span>
                      </header>
                      {rows.map((g) => (
                        <GameCard
                          key={g.id + g.at}
                          game={g}
                          forecast={forecasts.get(g.id)}
                        />
                      ))}
                    </section>
                  );
                })
            ) : (
              <div className="empty">
                {state.mode === "saved"
                  ? "No saved matches in the schedule. Tap the star beside a match to follow it here."
                  : state.mode === "warnings"
                    ? "No active warnings in this view."
                    : state.mode === "shortlist"
                      ? "No shortlisted fixtures. The form favorite’s estimated risk of failing to win is below 40%."
                      : state.query
                        ? "No results. Try another team or league."
                        : "No scheduled matches. Choose a different day or browse the three-week schedule."}
              </div>
            )}
          </div>
        </Panel>
      </div>
      <aside className="detail">
        {target ? (
          <MatchDetail target={target} />
        ) : (
          <div className="empty">
            Select a fixture to calculate its forecast.
          </div>
        )}
      </aside>
    </div>
  );
}

type Ranked = NonNullable<
  NonNullable<ReturnType<typeof slipModel>>["ranked"]
>;

function slipRow(
  pick: Pick,
  index: number,
  selected: boolean,
  swaps: Pick[],
) {
  const g = pick.game;
  return (
    <section className={`slip-row ${selected ? "selected" : ""}`} key={g.id}>
      <button className="slip-game" onClick={() => selectGame(g.id)}>
        <span className="subtle">#{index + 1}</span>
        <span>
          <TeamMark name={g.home} />
          <TeamMark name={g.away} />
        </span>
        <span className="slip-teams">
          <strong>
            {g.home} v {g.away}
          </strong>
          <em>
            {dayLabel(g.at)} · {timeLabel(g.at)}
          </em>
        </span>
      </button>
      <button className="slip-pick" onClick={() => slipToggle(g.id)}>
        <span className="pick-check">{selected ? "✓" : "+"}</span>
        <span className="slip-label">
          <strong>{pick.label}</strong>
          <em>
            {pick.pinned ? "Manual · " : ""}
            {pick.major ? "Major · " : ""}
            {pct(pick.probability)} · {pick.decision ?? ""}
            {pick.reason ? " · " + pick.reason : ""}
          </em>
        </span>
        <strong>{pick.price ? pick.price.toFixed(2) : "—"}</strong>
      </button>
      {swaps.length ? (
        <div className="swap-list">
          <p className="subtle">Which pick should this replace?</p>
          {swaps.map((s) => (
            <button
              className="swap-row"
              key={s.game.id}
              onClick={() => slipSwap(g.id, s.game.id)}
            >
              <span>
                <strong>
                  {s.game.home} v {s.game.away}
                </strong>
                <em>
                  {s.label} · {s.price ? s.price.toFixed(2) : "—"}
                </em>
              </span>
              ⇄
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function slipResults(ranked: Ranked, filter: Criteria) {
  const data = getData();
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
      (p) => data?.checked[p.game.at.slice(0, 10)] ?? Infinity,
    ),
  );
  const showSlip = state.slip.showSlip;
  const rows = top
    .map((p, i) => {
      const active = chosen.includes(p.game.id);
      if (showSlip ? !active : i >= state.slip.limit && !active) return null;
      return slipRow(
        p,
        i,
        active,
        state.slip.swap === p.game.id && full ? picks : [],
      );
    })
    .filter(Boolean);
  return (
    <>
      {missing.length
        ? missing.map(([id, label]) => (
            <button
              className="slip-row missing"
              key={id}
              onClick={() => pinEvent(id)}
            >
              <strong>{label} · Unavailable, excluded</strong>
              <span className="subtle">Tap to remove this event</span>
            </button>
          ))
        : null}
      {!eligible ? (
        <Panel>
          <h2>{priced ? "Not enough matches" : "No recent prices"}</h2>
          <p className="note">
            Found {eligible} of {filter.count} automatic picks. Widen your date
            or odds range, refresh prices or choose fewer matches.
          </p>
        </Panel>
      ) : null}
      {eligible && eligible < filter.count ? (
        <Panel>
          <p className="note">
            Only {eligible} eligible matches in this range. Raise the match
            count, widen the odds or date range, or refresh prices.
          </p>
        </Panel>
      ) : null}
      {assessment ? (
        <Panel className="slip-summary">
          <div className="between">
            <div>
              <p className="eyebrow">Your slip</p>
              <h2 style={{ margin: 0 }}>
                {filter.count
                  ? picks.length + (pins.length ? " + " + pins.length + " pinned" : "")
                  : "Manual picks"}
              </h2>
            </div>
            <div className="combined">
              <span className="subtle">Combined odds</span>
              <strong>
                {combined && Number.isFinite(combined)
                  ? combined >= 1e7
                    ? combined.toExponential(2)
                    : combined.toFixed(2)
                  : "—"}
              </strong>
            </div>
          </div>
          <h3>{assessment.verdict}</h3>
          <p className="note">
            All {all.length} to land · {pct(assessment.chance)} forecast
            {assessment.comparison !== undefined
              ? " · " + pct(assessment.comparison) + " form model"
              : ""}
            . Assumes independent games.
          </p>
          <p className="note">
            Weakest · {assessment.weakest.game.home} v{" "}
            {assessment.weakest.game.away} · {assessment.weakest.label} (
            {pct(assessment.weakest.probability)})
          </p>
          {assessment.repeated.length ? (
            <p className="note">
              Repeated teams · {assessment.repeated.join(", ")}. Shared form and
              availability can link these outcomes.
            </p>
          ) : null}
          {assessment.disputed.map((p, i) => (
            <p className="note" key={i}>
              {p.label} · {pct(p.probability)} forecast vs{" "}
              {pct(p.alternative!)} form model
            </p>
          ))}
          {assessment.risky.length ? (
            <p className="note">
              Check{" "}
              {assessment.risky
                .map(
                  (p) =>
                    p.game.home + " v " + p.game.away + " · " + p.decision,
                )
                .join(", ")}{" "}
              before relying on the estimate.
            </p>
          ) : null}
          {!combined ? (
            <p className="note">
              Combined odds unavailable for unpriced events.
            </p>
          ) : null}
        </Panel>
      ) : null}
      {pins.map((p, i) => slipRow(p, i, true, []))}
      {top.length ? (
        <>
          <Segmented
            labels={[`Top ${top.length}`, `My slip (${all.length})`]}
            value={showSlip ? 1 : 0}
            onChange={(i) => slipShowSlip(i === 1)}
          />
          {showSlip && !all.length ? (
            <p className="note">
              Select picks from the ranked matches to fill your slip.
            </p>
          ) : null}
          {rows}
          {!showSlip && top.length > state.slip.limit ? (
            <Button wide onClick={slipMore}>
              Show more matches
            </Button>
          ) : null}
          <p className="note">
            Oldest price check ·{" "}
            {Number.isFinite(stamp)
              ? new Date(stamp).toLocaleString()
              : "unknown"}
            . Prices can change. Combined odds multiply the selected prices. No
            wager is placed.
          </p>
        </>
      ) : (
        <Panel>
          <h2>How picks are ranked</h2>
          <p className="note">
            Vision checks match results, goal totals and handicaps against your
            range. Wait and Abstain decisions are excluded. For each match, the
            builder ranks picks by the lower of the main and form estimates when
            both exist. Reconsider picks come last.
          </p>
          <p className="note">
            Prices are snapshots and may change. The slip is a forecast only.
          </p>
        </Panel>
      )}
    </>
  );
}

function Slip() {
  useStoreVersion();
  const data = getData();
  const model = slipModel();
  if (!data || !model) return null;
  const { days, from, through, settings, built, filter, ranked } = model;
  const stamp = Math.min(
    ...data.context.games
      .filter((g) => g.quotes?.length && Date.parse(g.at) > state.now)
      .map((g) => data.checked[g.at.slice(0, 10)] ?? Infinity),
  );
  const s = state.slip;
  return (
    <div className="layout" style={{ gridTemplateColumns: "1fr" }}>
      <Panel>
        <div className="between">
          <div>
            <p className="eyebrow">Bet slip</p>
            <h2 style={{ margin: 0 }}>Decimal odds per pick</h2>
          </div>
          <Badge tone="publish">Local</Badge>
        </div>
        <div className="price-grid">
          <Field label="Minimum">
            <Input
              type="text"
              inputMode="decimal"
              value={s.min}
              placeholder="1.50"
              onChange={(event) => {
                s.min = event.target.value;
                slipFilterChanged();
              }}
            />
          </Field>
          <Field label="Maximum">
            <Input
              type="text"
              inputMode="decimal"
              value={s.max}
              placeholder="2.00"
              onChange={(event) => {
                s.max = event.target.value;
                slipFilterChanged();
              }}
            />
          </Field>
          <Field label="Automatic matches">
            <Input
              type="number"
              min={1}
              value={s.count}
              onChange={(event) => {
                s.count = Math.max(1, Math.floor(Number(event.target.value) || 1));
                slipFilterChanged();
              }}
            />
          </Field>
        </div>
        {s.attempted && !settings ? (
          <p className="note warn">
            Enter odds from 1.01 to 1000 with up to two decimals. Minimum cannot
            exceed maximum, and matches must be a whole number of at least one.
          </p>
        ) : null}
        <Button
          wide
          onClick={() => {
            s.rangeOpen = !s.rangeOpen;
            notify();
          }}
        >
          {s.range.length
            ? shortDay(from) + (through !== from ? " – " + shortDay(through) : "")
            : "Today"}{" "}
          · Date range
        </Button>
        {s.rangeOpen ? (
          <>
            <div className="day-chips">
              {days.map((d) => (
                <button
                  key={d}
                  className={d >= from && d <= through ? "active" : ""}
                  onClick={() => slipPickDay(d)}
                >
                  {shortDay(d)}
                </button>
              ))}
            </div>
            <div className="between">
              <Button onClick={slipToday}>Today only</Button>
              <Button onClick={slipAll}>Next 21 days</Button>
            </div>
            <p className="note">
              Choose the first and last day. Tap the same day twice for one
              date.
            </p>
          </>
        ) : null}
        <CheckButton
          checked={s.major}
          onToggle={slipToggleMajor}
          label="Prioritize major games and teams"
        />
        {s.major ? (
          <p className="note">
            Major tournaments and leading teams first. Reconsider, Wait and
            Abstain are excluded.
          </p>
        ) : null}
        <Button variant="primary" wide onClick={buildSlip}>
          {built ? "Rebuild slip" : "Build slip"}
        </Button>
        <div className="between">
          <div>
            <p className="subtle">DraftKings via ESPN</p>
            <p className="note">
              {Number.isFinite(stamp)
                ? "As of " + new Date(stamp).toLocaleString()
                : "No cached prices"}
            </p>
          </div>
          <Button
            onClick={() => {
              state.slip.built = undefined;
              state.slip.chosen = undefined;
              void refreshFixtures();
              notify();
            }}
          >
            Refresh prices
          </Button>
        </div>
        {state.warning ? <p className="note warn">{state.warning}</p> : null}
      </Panel>
      <Button onClick={() => (state.view = "matches", notify())}>
        + Find a match to add
      </Button>
      <p className="note">
        Pin a specific event from Matches → Markets. Pinned events stay in your
        slip outside the automatic filters and replace any pick for the same
        game.
      </p>
      {ranked && filter ? slipResults(ranked, filter) : null}
    </div>
  );
}

function Matchup() {
  useStoreVersion();
  const data = getData();
  const teams = Object.keys(data?.leagues[state.custom.league]?.teams ?? {}).sort(
    (a, b) => a.localeCompare(b),
  );
  useEffect(() => {
    if (!teams.length) return;
    let changed = false;
    if (!teams.includes(state.custom.home)) {
      state.custom.home = teams[0];
      changed = true;
    }
    if (!teams.includes(state.custom.away) || state.custom.away === state.custom.home) {
      state.custom.away = teams.find((t) => t !== state.custom.home) ?? teams[1];
      changed = true;
    }
    if (changed) notify();
  }, [state.custom.league, data]);
  if (!data) return null;
  const leagues = Object.entries(data.leagues).sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );
  const forecast = matchupForecast();
  const home = teams.includes(state.custom.home)
    ? state.custom.home
    : (teams[0] ?? "");
  const away =
    teams.includes(state.custom.away) && state.custom.away !== home
      ? state.custom.away
      : (teams.find((t) => t !== home) ?? teams[1] ?? "");
  const target =
    forecast && state.matchup
      ? {
          kind: "custom" as const,
          league: state.matchup.league,
          home: state.matchup.home,
          away: state.matchup.away,
          neutral: state.matchup.neutral,
          forecast,
        }
      : undefined;
  return (
    <div className="layout" style={{ gridTemplateColumns: "1fr" }}>
      <Panel>
        <p className="eyebrow">Matchup lab</p>
        <h2>Forecast any covered matchup</h2>
        <p className="subtle">
          The same local model calculates ratings, form context, warnings,
          momentum and markets. No server-side prediction API is used.
        </p>
        <div className="matchup-form">
          <Field label="Competition">
            <Select
              value={state.custom.league}
              onChange={(event) => {
                state.custom.league = event.target.value;
                state.custom.home = "";
                state.custom.away = "";
                state.matchup = undefined;
                state.matchTab = 0;
                notify();
              }}
            >
              {leagues.map(([code, league]) => (
                <option key={code} value={code}>
                  {league.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Home team">
            <Select
              value={home}
              onChange={(event) => {
                state.custom.home = event.target.value;
                state.matchup = undefined;
                notify();
              }}
            >
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Away team">
            <Select
              value={away}
              onChange={(event) => {
                state.custom.away = event.target.value;
                state.matchup = undefined;
                notify();
              }}
            >
              {teams.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </Select>
          </Field>
          <CheckButton
            checked={state.custom.neutral}
            onToggle={() => {
              state.custom.neutral = !state.custom.neutral;
              state.matchup = undefined;
              notify();
            }}
            label="Neutral venue"
          />
          <Button variant="primary" onClick={runMatchup}>
            Run model
          </Button>
        </div>
        <p className="note">
          Hypothetical match using ratings through{" "}
          {data.leagues[state.custom.league]?.last}. Includes teams that have
          since changed divisions.
        </p>
      </Panel>
      <div>
        {target ? (
          <MatchDetail target={target} />
        ) : (
          <div className="empty">
            Choose a competition and two teams, then run the browser model.
          </div>
        )}
      </div>
    </div>
  );
}

function History() {
  useStoreVersion();
  const data = getData();
  if (!data) return null;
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
  return (
    <div className="layout" style={{ gridTemplateColumns: "1fr" }}>
      <Panel>
        <p className="eyebrow">History</p>
        <h2>Model benchmarks</h2>
        <p className="subtle">
          Monthly walk-forward evaluation from August 2025. The table excludes
          live availability, lineup, news and weather effects, which require
          prospective evaluation. Lower log loss and Brier scores are better.
        </p>
        <Segmented
          labels={pools.map((p) =>
            p === "INT"
              ? "National teams"
              : p === "CLUB"
                ? "International clubs"
                : "Domestic",
          )}
          value={pools.indexOf(state.historyPool)}
          onChange={(i) => {
            state.historyPool = pools[i];
            notify();
          }}
        />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Model</th>
                <th>Matches</th>
                <th>1X2</th>
                <th>Log loss</th>
                <th>Brier</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(stats).map(([key, v]) => (
                <tr key={key}>
                  <td>{labels[key] ?? key}</td>
                  <td>{v.n.toLocaleString()}</td>
                  <td>{(v.accuracy * 100).toFixed(1)}%</td>
                  <td>{v.logLoss.toFixed(4)}</td>
                  <td>{v.brier.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="note">
          Release {data.asOf} · v0.4.0 · {data.trainingRows.toLocaleString()}{" "}
          training results bundled. Probabilities are estimates, not
          guarantees.
        </p>
      </Panel>
    </div>
  );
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

function Settings() {
  useStoreVersion();
  const data = getData();
  if (!data) return null;
  const { total, parts } = storageEstimate();
  const teams = Object.values(data.leagues).reduce(
    (n, league) => n + Object.keys(league.teams).length,
    0,
  );
  const metrics = data.metrics.all;
  return (
    <div className="layout" style={{ gridTemplateColumns: "1fr" }}>
      <Panel>
        <h2>Appearance</h2>
        <Segmented
          labels={["System", "Light", "Dark"]}
          value={["system", "light", "dark"].indexOf(state.appearance)}
          onChange={(i) =>
            setAppearance(["system", "light", "dark"][i] as "system" | "light" | "dark")
          }
        />
        <CheckButton
          checked={state.material}
          onToggle={toggleMaterial}
          label="Material 3 Expressive"
        />
        <p className="note">
          Use system colors and rounder cards where supported. Other browsers
          use a teal Material fallback. The interface uses the system font.
        </p>
      </Panel>
      <Panel>
        <p className="eyebrow">Local storage</p>
        <h2>
          {total > 1048576
            ? (total / 1048576).toFixed(2) + " MB"
            : Math.ceil(total / 1024) + " KB"}
        </h2>
        {parts.map(([k, n]) => (
          <div className="between" key={k}>
            <span className="subtle">{k}</span>
            <span>{n.toLocaleString()} B</span>
          </div>
        ))}
        <p className="note">
          Browser preferences and checked-price timestamps only. The release
          database is bundled with the app and is not duplicated in storage.
        </p>
      </Panel>
      <Panel>
        <h2>Offline database</h2>
        {(
          [
            [
              "Results since January 2016",
              Object.values(data.results).reduce((a, r) => a + r.length, 0),
            ],
            ["Saved matches", state.favorites.size],
            ["Pinned slip events", Object.keys(state.pinned).length],
            [
              "Manual squad edits",
              Object.values(state.changes).flat().length,
            ],
          ] as [string, number][]
        ).map(([k, n]) => (
          <div className="between" key={k}>
            <span className="subtle">{k}</span>
            <strong>{Number(n).toLocaleString()}</strong>
          </div>
        ))}
        <p className="note">
          Release {data.asOf} · v0.4.0
        </p>
      </Panel>
      <Panel>
        <h2>Manage data</h2>
        <Button wide onClick={clearBrowserData}>
          Clear browser preferences
        </Button>
        <p className="note">
          Remove saved matches, pinned slip events, squad edits, checked-price
          timestamps and appearance settings. The bundled model is unchanged.
        </p>
        <div className="about-grid">
          <div className="about-card">
            <strong>{Object.keys(data.leagues).length}</strong>
            <span className="subtle">model pools</span>
          </div>
          <div className="about-card">
            <strong>{teams.toLocaleString()}</strong>
            <span className="subtle">team ratings</span>
          </div>
          <div className="about-card">
            <strong>{data.trainingRows.toLocaleString()}</strong>
            <span className="subtle">training results</span>
          </div>
          <div className="about-card">
            <strong>{metrics.n.toLocaleString()}</strong>
            <span className="subtle">holdout matches</span>
          </div>
          <div className="about-card">
            <strong>{pct(metrics.model.accuracy)}</strong>
            <span className="subtle">holdout 1X2 accuracy</span>
          </div>
          <div className="about-card">
            <strong>{data.asOf}</strong>
            <span className="subtle">release date</span>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export default function App() {
  useStoreVersion();
  const data = getData();
  const [ready, setReady] = useState(!!data);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    loadPreferences();
    applyTheme();
    let alive = true;
    loadModel((message) => {
      state.status = message;
      notify();
    })
      .then((model) => {
        if (!alive) return;
        setData(model as ModelData);
        restoreChecked();
        state.day = scheduleDays()[0];
        state.status = "";
        notify();
        setReady(true);
      })
      .catch((error) => {
        setLoadError(
          error instanceof Error ? error.message : String(error),
        );
        state.warning = String(error);
        notify();
      });
    const timer = setInterval(() => {
      state.now = Date.now();
      if (state.view === "matches" || state.view === "slip") notify();
    }, 60000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  if (!ready) {
    if (loadError)
      return (
        <main className="loading">
          <div className="loading-card">
            <h1>Model failed to load</h1>
            <p className="subtle">{loadError}</p>
            <Button variant="primary" onClick={() => location.reload()}>
              Try again
            </Button>
          </div>
        </main>
      );
    return (
      <main className="loading">
        <div className="loading-card">
          <div className="mark" style={{ margin: "0 auto 18px" }}>
            PV
          </div>
          <p className="eyebrow">Parisport Vision</p>
          <h1>Loading the local model</h1>
          <p className="subtle">
            Fitting ratings and specialists in your browser. The first load can
            take a few seconds.
          </p>
          <Progress />
          <p className="note">{state.status || "Reading the release pack"}</p>
        </div>
      </main>
    );
  }
  if (!data) return null;
  const views: [string, string, string][] = [
    ["matches", "Matches", "M"],
    ["slip", "Bet slip", "S"],
    ["matchup", "Matchup", "U"],
    ["history", "History", "H"],
    ["settings", "Settings", "G"],
  ];
  return (
    <div id="app">
      <header className="topbar">
        <div className="brand">
          <div className="mark">PV</div>
          <div>
            <p className="eyebrow">Parisport Vision</p>
            <h1>Browser forecast model</h1>
          </div>
        </div>
        <div className="row">
          <Badge tone="publish">Local inference</Badge>
          <Button
            disabled={state.refreshing}
            onClick={() => void refreshFixtures()}
          >
            {state.refreshing ? "Refreshing…" : "Refresh fixtures"}
          </Button>
        </div>
      </header>
      <div className={state.warning ? "status error" : "status"}>
        {state.status ||
          `Release data ${data.asOf} · ${Object.keys(data.leagues).length} pools ready`}
      </div>
      <main id="view">
        {state.view === "matches" ? (
          <Matches />
        ) : state.view === "slip" ? (
          <Slip />
        ) : state.view === "matchup" ? (
          <Matchup />
        ) : state.view === "history" ? (
          <History />
        ) : (
          <Settings />
        )}
      </main>
      <nav className="bottom-nav" aria-label="Sections">
        {views.map(([view, label, icon]) => (
          <button
            key={view}
            className={state.view === view ? "active" : ""}
            aria-label={label}
            onClick={() => {
              state.view = view as typeof state.view;
              notify();
            }}
          >
            <NavIcon kind={icon} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
