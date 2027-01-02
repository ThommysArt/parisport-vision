import { journalKey, journalSummary, recordForecasts } from "./journal";
import { matchResult } from "@vision/model/priceModel";
import { SlipMarkets, priceLabel } from "./components/SlipMarkets";
import { SportBuilder } from "./components/SportBuilder";
import { saveCourts } from "./store";
import {
  slipReview,
  slipMode,
  modes,
  selectMode,
} from "@vision/model/courtSlip";
import { CourtLab } from "./components/CourtLab";
import type { Game } from "@vision/model/courts";
import { Courts, CourtPicks, CourtPage } from "./components/Courts";
import { sports } from "@vision/model/courts";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { CalendarDays, Plus, X } from "lucide-react";
import { Button as Action } from "@/components/ui/button";
import { SelectItem } from "@/components/ui/select";
import { useEffect, useState } from "react";
import benchmark from "@vision/model/benchmark.json";
import {
  rank,
  assess,
  reviewReason,
  type Criteria,
  type Pick,
} from "@vision/model/slip";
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
  slipSelection,
  setSlipDraft,
  scheduleDays,
  resultDays,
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
  maybeAutoRetrain,
  retrainLocal,
  type Mode,
} from "./store";
import { pct, dayLabel, shortDay, timeLabel, flags, localDay } from "./util";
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
import { TeamMark } from "./components/bits";
import { MatchDetail } from "./components/MatchDetail";

import mark from "../../native/assets/vision.svg";
import {
  Star,
  Search,
  ArrowLeft,
  RefreshCw,
  House,
  Ticket,
  Swords,
  ChartColumn,
  Settings2,
} from "lucide-react";
const navIcons = {
  M: House,
  S: Ticket,
  U: Swords,
  H: ChartColumn,
  G: Settings2,
};
function NavIcon({ kind }: { kind: keyof typeof navIcons }) {
  const Icon = navIcons[kind];
  return <Icon aria-hidden="true" />;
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
  const fav = state.favorites.has(game.id);
  const p =
    forecast &&
    matchResult(
      game,
      forecast.m.result,
      getData()?.checked[game.at.slice(0, 10)],
      state.now,
      !!state.changes[game.id]?.length,
      forecast.surprises,
    ).result;
  return (
    <article className={selected ? "ticket chosen" : "ticket"}>
      <Action
        variant="ghost"
        className="save"
        aria-pressed={fav}
        aria-label={`${fav ? "Unsave" : "Save"} ${game.home} vs ${game.away}`}
        onClick={() => toggleFavorite(game.id)}
      >
        <Star size={17} fill={fav ? "currentColor" : "none"} />
      </Action>
      <Action
        variant="ghost"
        className="ticket-open"
        onClick={() => selectGame(game.id)}
        aria-current={selected}
      >
        <span className="duel">
          <span>
            <TeamMark name={game.home} />
            {game.home}
          </span>
          <b>VS</b>
          <span>
            <TeamMark name={game.away} />
            {game.away}
          </span>
        </span>
        <span className="stub">
          <span>
            {started
              ? game.score
                ? "Full time"
                : "Started"
              : (forecast?.decision ?? competitionLabel(game))}
          </span>
          <span>
            <strong>{game.score?.join(" : ") ?? timeLabel(game.at)}</strong>
            <small>{dayLabel(game.at)}</small>
          </span>
          <span>
            {game.score ? (
              "Match report"
            ) : p ? (
              <>
                1 · X · 2<small>{p.map((x) => pct(x)).join(" ")}</small>
              </>
            ) : (
              "Forecast"
            )}
          </span>
        </span>
      </Action>
    </article>
  );
}

function Matches() {
  useStoreVersion();
  const data = getData();
  const directory = state.mode === "leagues" && !state.query.trim();
  const games = directory ? eligibleGames() : filteredGames();
  const forecasts = directory ? new Map() : forecastsFor(games);
  const detailGames = filteredGames();
  const selectedGame =
    detailGames.find((g) => g.id === state.selected) ?? detailGames[0];
  useEffect(() => {
    if (selectedGame && state.selected !== selectedGame.id) {
      state.selected = selectedGame.id;
      state.matchTab = 0;
      state.lab = undefined;
      notify();
    }
  }, [selectedGame?.id, state.selected]);
  if (!data) return null;
  const days = state.mode === "results" ? resultDays() : scheduleDays();
  const leagues = Object.entries(data.leagues).sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );
  const modes: [Mode, string][] = [
    ["games", "Games"],
    ["results", "Results"],
    ["leagues", "Leagues"],
    ["warnings", "Warnings"],
    ["shortlist", "Shortlist"],
    ["saved", "Saved"],
  ];
  const target = selectedGame ? detailTarget() : undefined;
  return (
    <div
      className={
        "layout fixtures" + (state.showDetail ? " showing-detail" : "")
      }
    >
      <div className="stack">
        <Panel>
          <div className="board-heading">
            <div>
              <h1>{directory ? "Leagues" : "Matches"}</h1>
            </div>
            <span aria-live="polite">
              {directory
                ? new Set(games.map((g) => g.league)).size + " leagues"
                : games.length + " fixtures"}
            </span>
          </div>
          <div className="controls">
            <div className="search">
              <Search size={18} />
              <Input
                type="text"
                aria-label="Find a team or competition"
                placeholder="Find a team or competition"
                value={state.query}
                onChange={(event) => {
                  state.query = event.target.value;
                  notify();
                }}
              />
              {state.query && (
                <Action
                  variant="ghost"
                  size="icon"
                  aria-label="Clear search"
                  onClick={() => {
                    state.query = "";
                    notify();
                  }}
                >
                  <X />
                </Action>
              )}
            </div>
            <ModeTabs
              tabs={modes.map(
                ([key, label]) => [key, label] as [string, string],
              )}
              value={state.mode}
              onChange={(value) => setMode(value as Mode)}
            />
            <div className="control-grid">
              {state.query.trim() ||
              state.mode === "saved" ||
              state.mode === "leagues" ? (
                <span className="note self-center">All {days.length} days</span>
              ) : (
                <Field label="Date">
                  <Select
                    value={state.day}
                    onValueChange={(v) => {
                      state.day = v;
                      notify();
                    }}
                  >
                    {days.map((d) => (
                      <SelectItem key={d} value={d}>
                        {shortDay(d)}
                      </SelectItem>
                    ))}
                    <SelectItem value="all">All {days.length} days</SelectItem>
                  </Select>
                </Field>
              )}
              <Field label="Competition">
                <Select
                  value={state.league || "all"}
                  onValueChange={(v) => {
                    state.league = v === "all" ? "" : v;
                    notify();
                  }}
                >
                  <SelectItem value="all">All competitions</SelectItem>
                  {leagues.map(([code, league]) => (
                    <SelectItem key={code} value={code}>
                      {league.name}
                    </SelectItem>
                  ))}
                </Select>
              </Field>
            </div>
          </div>
        </Panel>
        <Panel>
          <div className="list">
            {directory && games.length ? (
              leagues.map(([code, league]) => {
                const rows = games.filter((g) => g.league === code);
                if (!rows.length) return null;
                return (
                  <Action
                    variant="ghost"
                    key={code}
                    className="league-card"
                    onClick={() => openLeague(code)}
                  >
                    <span className="league-flag">
                      {flags[code]?.[0] ?? "•"}
                    </span>
                    <span className="league-name">
                      {league.name}
                      <small className="subtle">
                        {[
                          ...new Set(
                            rows.map(
                              (g) =>
                                g.tournament || flags[code]?.[1] || league.name,
                            ),
                          ),
                        ]
                          .filter((name) => name !== league.name)
                          .join(" · ")}
                      </small>
                    </span>
                    <strong>{rows.length}</strong>
                  </Action>
                );
              })
            ) : games.length ? (
              [...new Set(games.map((g) => g.league))].map((code) => {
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
                {state.mode === "results"
                  ? "No completed matches for this selection. Try another date or refresh results."
                  : state.mode === "saved"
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
        <Action
          variant="ghost"
          className="return"
          onClick={() => {
            state.showDetail = false;
            notify();
            requestAnimationFrame(() =>
              document
                .querySelector(".chosen")
                ?.scrollIntoView({ block: "center" }),
            );
          }}
        >
          <ArrowLeft size={17} /> Matches
        </Action>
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

type Ranked = NonNullable<NonNullable<ReturnType<typeof slipModel>>["ranked"]>;

function slipRow(
  pick: Pick,
  index: number,
  selected: boolean,
  swaps: Pick[],
  choices?: Pick[],
  filter?: Criteria,
) {
  const g = pick.game;
  return (
    <section className={`slip-row ${selected ? "selected" : ""}`} key={g.id}>
      <Action
        variant="ghost"
        className="slip-game"
        onClick={() => {
          Object.assign(state, {
            view: "matches",
            mode: "games",
            league: "",
            query: "",
            day: "all",
          });
          selectGame(g.id);
        }}
      >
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
      </Action>
      <Action
        variant="ghost"
        className="slip-pick"
        aria-label={pick.pinned ? "Remove " + pick.label : undefined}
        onClick={() => (pick.pinned ? pinEvent(g.id) : slipToggle(g.id))}
      >
        <span className="pick-check">
          {pick.pinned ? <X /> : selected ? "✓" : "+"}
        </span>
        <span className="slip-label">
          <strong>{pick.label}</strong>
          <em>
            {pick.pinned ? "Manual · " : ""}
            {pick.major ? "Major · " : ""}
            {pct(pick.probability)}
            {pick.alternative !== undefined
              ? " / " + pct(pick.alternative) + " form"
              : ""}{" "}
            · {pick.decision ?? ""}
            {pick.reason ? " · " + pick.reason : ""}
          </em>
        </span>
        <strong>{priceLabel(pick)}</strong>
      </Action>
      {!pick.warning && reviewReason(pick) && (
        <p className="note warn">{reviewReason(pick)}</p>
      )}
      {pick.warning && (
        <p className="note warn">
          {pick.reason === "Squad disruption" ? "Absences · " : ""}
          {pick.warning}
        </p>
      )}
      {choices && filter && (
        <SlipMarkets
          key={[g.id, pick.label, pick.priceSource, pick.price].join("/")}
          pick={pick}
          choices={choices}
          filter={filter}
          active={selected}
        />
      )}
      {swaps.length ? (
        <div className="swap-list">
          <p className="subtle">Which pick should this replace?</p>
          {swaps.map((s) => (
            <Action
              variant="ghost"
              className="swap-row"
              key={s.game.id}
              onClick={() => slipSwap(g.id, s.game.id)}
            >
              <span>
                <strong>
                  {s.game.home} v {s.game.away}
                </strong>
                <em>
                  {s.label} · {priceLabel(s)}
                </em>
              </span>
              ⇄
            </Action>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function slipResults(ranked: Ranked, filter: Criteria) {
  const data = getData();
  const { eligible, draft, selected } = ranked;
  const { pins, top, picks, full, chosen } = slipSelection(ranked, filter);
  const preview = assess(draft);
  const manual = state.slip.chosen !== undefined;
  const football = [...pins, ...picks];
  const estimated = football.some((p) => p.estimated);
  const forecastOnly = football.some((p) => p.priceSource === "forecast");
  const { all, assessment, combined } = slipReview(
    football,
    state.courts,
    state.now,
  );
  const missing = Object.entries(state.pinned).filter(
    ([id]) => !pins.some((p) => p.game.id === id),
  );
  const stamp = Math.min(
    ...[...top, ...pins]
      .filter((p) => p.priceSource === "feed")
      .map((p) => data?.checked[p.game.at.slice(0, 10)] ?? Infinity),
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
        ranked.markets.get(p.game.id),
        filter,
      );
    })
    .filter(Boolean);
  return (
    <>
      {missing.length
        ? missing.map(([id, label]) => (
            <Action
              variant="ghost"
              className="slip-row missing"
              key={id}
              onClick={() => pinEvent(id)}
            >
              <strong>{label} · Unavailable, excluded</strong>
              <span className="subtle">Tap to remove this event</span>
            </Action>
          ))
        : null}
      {filter.count > 0 && (
        <Panel>
          <h2>
            {!eligible
              ? "No matching markets"
              : manual
                ? "Manual selection"
                : !selected.length
                  ? "Review only"
                  : selected.length + " of " + filter.count + " shortlisted"}
          </h2>
          <p className="note">{ranked.breakdown}</p>
          {!manual && preview && selected.length < draft.length && (
            <>
              <p className="note warn">
                {draft.length}-pick draft · {pct(preview.chance)} to land
                {preview.comparison !== undefined
                  ? " / " + pct(preview.comparison) + " form"
                  : ""}
                , assuming independence.
                {preview.risky.length > 0 &&
                  " " + preview.risky.length + " flagged for review."}
              </p>
              <p className="note">
                The shortlist requires at least a 50% combined chance using the
                lower forecast for each pick. It skips flagged matches, repeated
                teams, large model disagreements and quotes below break-even.
              </p>
              <Button wide onClick={() => setSlipDraft(draft)}>
                Use full draft ({draft.length})
              </Button>
            </>
          )}
          {manual && eligible > 0 && (
            <Button wide onClick={() => setSlipDraft()}>
              Reset to shortlist
            </Button>
          )}
        </Panel>
      )}
      {assessment ? (
        <Panel className="slip-summary">
          <div className="between">
            <div>
              <p className="eyebrow">{manual ? "Your draft" : "Your slip"}</p>
              <h2 style={{ margin: 0 }}>
                {filter.count
                  ? picks.length +
                    (pins.length ? " + " + pins.length + " pinned" : "")
                  : "Manual picks"}
              </h2>
            </div>
            <div className="combined">
              <span className="subtle">
                {combined && estimated ? "Est. combined odds" : "Combined odds"}
              </span>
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
          {manual && (
            <p className="note warn">
              Rebuilding clears custom markets and prices.
            </p>
          )}
          <p className="note">
            All {all.length} to land · {pct(assessment.chance)} forecast
            {assessment.comparison !== undefined
              ? " · " + pct(assessment.comparison) + " form model"
              : ""}
            . Assumes independent games.
          </p>
          {combined > 1 && Number.isFinite(combined) && (
            <p className="note">
              Break-even at {estimated ? "estimated" : "combined"} odds ·{" "}
              {combined > 2000 ? "<0.1" : (100 / combined).toFixed(1)}%.
              {forecastOnly
                ? " Some prices come from the forecast itself. Enter bookmaker odds to check value."
                : assessment.chance * combined < 1
                  ? " The main forecast is below break-even."
                  : ""}
            </p>
          )}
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
          {football
            .filter(
              (p) =>
                p.priceSource === "entered" &&
                (p.probability * p.price < 1 ||
                  (p.alternative ?? 1) * p.price < 1),
            )
            .map((p) => (
              <p key={p.game.id} className="note warn">
                {p.label} · your price {p.price.toFixed(2)} requires{" "}
                {(100 / p.price).toFixed(1)}% to break even.{" "}
                {Math.max(p.probability, p.alternative ?? 0) * p.price < 1
                  ? "The forecast falls short."
                  : "The models disagree on this price."}
              </p>
            ))}
          {assessment.disputed.map((p, i) => (
            <p className="note" key={i}>
              {p.label} · {pct(p.probability)} forecast vs {pct(p.alternative!)}{" "}
              form model
            </p>
          ))}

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
            {Number.isFinite(stamp)
              ? "Oldest price check · " +
                new Date(stamp).toLocaleString() +
                ". "
              : ""}
            Prices can change. Combined odds multiply the selected prices. No
            wager is placed.
          </p>
        </>
      ) : (
        <Panel>
          <h2>How picks are ranked</h2>
          <p className="note">
            Vision compares results, totals, both teams to score and handicaps.
            Within a match it blends the two forecasts with related bookmaker
            lines where available. Wait and Abstain are excluded. Reconsider
            picks are for review only.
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
      .filter((g) => {
        const day = localDay(new Date(g.at));
        return (
          day >= from &&
          day <= through &&
          g.quotes?.length &&
          Date.parse(g.at) > state.now
        );
      })
      .map((g) => data.checked[g.at.slice(0, 10)] ?? Infinity),
  );
  const s = state.slip;
  return (
    <div className="layout" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
      <Panel className="builder">
        <div className="between">
          <h2>Builder</h2>
          <CheckButton
            checked={s.major}
            onToggle={slipToggleMajor}
            label="Major teams only"
          />
        </div>
        <div className="price-grid">
          <Field label="Min odds">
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
          <Field label="Max odds">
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
          <Field label="Auto picks">
            <Input
              type="number"
              min={1}
              value={s.count}
              onChange={(event) => {
                s.count = Math.max(
                  1,
                  Math.floor(Number(event.target.value) || 1),
                );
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
          aria-expanded={s.rangeOpen}
          aria-controls="slip-days"
          onClick={() => {
            s.rangeOpen = !s.rangeOpen;
            notify();
          }}
        >
          <CalendarDays />{" "}
          {s.range.length
            ? shortDay(from) +
              (through !== from ? " – " + shortDay(through) : "")
            : "Today"}{" "}
          · Date range
        </Button>
        {s.rangeOpen ? (
          <>
            <div className="day-chips" id="slip-days">
              {days.map((d) => (
                <Action
                  variant="ghost"
                  key={d}
                  aria-label={shortDay(d)}
                  aria-pressed={d >= from && d <= through}
                  className={d >= from && d <= through ? "active" : ""}
                  onClick={() => slipPickDay(d)}
                >
                  <small>
                    {new Date(d + "T12:00:00").toLocaleDateString(undefined, {
                      weekday: "short",
                    })}
                  </small>
                  {Number(d.slice(-2))}
                </Action>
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
        {s.major && (
          <p className="note">
            Automatic picks require a major team. Manual pins stay in place.
          </p>
        )}
        <div className="builder-actions">
          <Button variant="primary" onClick={buildSlip}>
            {built ? "Rebuild slip" : "Build slip"}
          </Button>
          <Button
            onClick={() => {
              state.view = "matches";
              state.showDetail = false;
              window.scrollTo(0, 0);
              notify();
            }}
          >
            <Plus />
            Add match
          </Button>
        </div>
        <div className="price-source">
          <span>
            DraftKings via ESPN
            <small>
              {Number.isFinite(stamp)
                ? new Date(stamp).toLocaleString(undefined, {
                    dateStyle: "short",
                    timeStyle: "short",
                  })
                : "No cached prices"}
            </small>
          </span>
          <Button
            disabled={state.refreshing}
            onClick={() => {
              state.slip.built = undefined;
              state.slip.chosen = undefined;
              void refreshFixtures();
              notify();
            }}
          >
            <RefreshCw />
            Refresh prices
          </Button>
        </div>
        <details>
          <summary>Prices and selection rules</summary>
          <p className="note">
            Estimated prices use related lines or forecasts with a 5% margin.
            Enter odds in Compare markets. Reconsider is for review only. Wait
            and Abstain are excluded.
          </p>
        </details>
        {state.warning ? <p className="note warn">{state.warning}</p> : null}
      </Panel>
      {!ranked && !state.courts.mixed && Object.keys(state.pinned).length ? (
        <Panel>
          <h2>Pinned picks</h2>
          {Object.entries(state.pinned).map(([id, label]) => {
            const match = data.context.games.find((g) => g.id === id);
            return (
              <div key={id} className="draft-pick">
                {match && (
                  <span className="pair">
                    <TeamMark name={match.home} />
                    <TeamMark name={match.away} />
                  </span>
                )}
                <div>
                  <strong>{label}</strong>
                  <p className="subtle">
                    {match ? match.home + " v " + match.away : "Unavailable"}
                  </p>
                </div>
                <Button
                  variant="icon"
                  aria-label={"Remove " + label}
                  onClick={() => pinEvent(id)}
                >
                  <X />
                </Button>
              </div>
            );
          })}
        </Panel>
      ) : null}
      {!ranked && (
        <p className="note">
          Choose a market to pin it here. Pinned picks replace automatic picks
          for that match.
        </p>
      )}
      {ranked && filter
        ? slipResults(ranked, filter)
        : state.courts.mixed
          ? slipResults(
              rank(
                data,
                data.players,
                state.changes,
                {
                  min: Infinity,
                  max: Infinity,
                  count: 0,
                  pinned: state.pinned,
                },
                state.now,
              ),
              { min: Infinity, max: Infinity, count: 0 },
            )
          : null}
    </div>
  );
}

function Matchup() {
  useStoreVersion();
  const data = getData();
  const teams = Object.keys(
    data?.leagues[state.custom.league]?.teams ?? {},
  ).sort((a, b) => a.localeCompare(b));
  useEffect(() => {
    if (!teams.length) return;
    let changed = false;
    if (!teams.includes(state.custom.home)) {
      state.custom.home = teams[0];
      changed = true;
    }
    if (
      !teams.includes(state.custom.away) ||
      state.custom.away === state.custom.home
    ) {
      state.custom.away =
        teams.find((t) => t !== state.custom.home) ?? teams[1];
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
    <div className="layout" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
      <Panel>
        <div className="matchup-form">
          <Field label="Competition">
            <Select
              value={state.custom.league}
              onValueChange={(v) => {
                state.custom.league = v;
                state.custom.home = "";
                state.custom.away = "";
                state.matchup = undefined;
                state.matchTab = 0;
                notify();
              }}
            >
              {leagues.map(([code, league]) => (
                <SelectItem key={code} value={code}>
                  {league.name}
                </SelectItem>
              ))}
            </Select>
          </Field>
          <Field label="Home team">
            <Select
              value={home}
              onValueChange={(v) => {
                if (state.custom.away === v) state.custom.away = home;
                state.custom.home = v;
                state.matchup = undefined;
                notify();
              }}
            >
              {teams.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </Select>
          </Field>
          <Field label="Away team">
            <Select
              value={away}
              onValueChange={(v) => {
                if (state.custom.home === v) state.custom.home = away;
                state.custom.away = v;
                state.matchup = undefined;
                notify();
              }}
            >
              {teams.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </Select>
          </Field>
          <Button
            disabled={!home || !away}
            onClick={() => {
              state.custom.home = away;
              state.custom.away = home;
              state.matchup = undefined;
              notify();
            }}
          >
            Swap sides
          </Button>
          <CheckButton
            checked={state.custom.neutral}
            onToggle={() => {
              state.custom.neutral = !state.custom.neutral;
              state.matchup = undefined;
              notify();
            }}
            label="Neutral venue"
          />
          <Button
            variant="primary"
            disabled={!home || !away || home === away}
            onClick={runMatchup}
          >
            Run model
          </Button>
        </div>
        <p className="note">
          Hypothetical match using ratings through{" "}
          {data.leagues[state.custom.league]?.last}. Includes teams that have
          since changed divisions.
        </p>
      </Panel>
      {target && (
        <div className="detail">
          <MatchDetail target={target} />
        </div>
      )}
    </div>
  );
}

function History() {
  useStoreVersion();
  const data = getData();
  if (!data) return null;
  const pools = Object.keys(benchmark) as (keyof typeof benchmark)[];
  const stats = benchmark[state.historyPool];
  const journal = journalSummary();
  const { selected, all, target } = journal.selection85;
  const court = state.historyPool in { NBA: 1, ATP: 1, WTA: 1 };
  const labels: Record<string, string> = {
    base: "Team ratings",
    blend: "Ratings & form blend",
    deployed: "Release model",
    trees: "Boosted trees",
    form: "Form specialist",
    selected: "Shortlist selection",
    record: "Record baseline",
  };
  return (
    <div className="layout" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>
      <Panel>
        <h2>Before kickoff</h2>
        <p className="subtle">
          Football · {journal.n} scored · {journal.pending} awaiting results.
          First automatic picks saved in this browser up to three days before
          kickoff. Manual edits are excluded.
        </p>
        {journal.temporary && (
          <p className="note">
            Storage unavailable. New picks will only last for this visit.
          </p>
        )}
        {journal.n > 0 && (
          <>
            <div className="table-wrap">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Match result</TableHead>
                    <TableHead>Correct</TableHead>
                    <TableHead>Accuracy</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[
                    { label: "All settled", row: all },
                    {
                      label: "Most confident 80%",
                      row: journal.selection.selected,
                    },
                    { label: "Most confident 85%", row: selected },
                  ].map(({ label, row }) => (
                    <TableRow key={label}>
                      <TableCell>{label}</TableCell>
                      <TableCell>
                        {row.hits} / {row.n}
                      </TableCell>
                      <TableCell>
                        {((row.accuracy ?? 0) * 100).toFixed(1)}%
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="note">
              The most confident {selected.n} picks averaged{" "}
              {((selected.meanConfidence ?? 0) * 100).toFixed(1)}% confidence.
              The 95% result goal requires {target} correct.
            </p>
            <p className="note">
              {all.draws} draws in all settled games, compared with{" "}
              {all.expectedDraws.toFixed(1)} expected. Misses ·{" "}
              {all.misses.unexpectedDraw} unexpected draws,{" "}
              {all.misses.drawPick} incorrect draw picks and{" "}
              {all.misses.reversedWinner} opposite winners.
            </p>
            {journal.eventRows.length > 0 && (
              <>
                <h3>Football events · 85% coverage</h3>
                <p className="subtle">
                  Each row ranks the first forecasts by confidence. Target 95%
                  correct with 85% verified. Player rows use the first choice
                  per team and require confirmed appearances. The last two
                  columns use all verified forecasts. “Detected” counts how
                  often the model predicted an event that happened or a stat
                  that exceeded its line.
                </p>
                <div className="table-wrap">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {[
                          "Event",
                          "Correct",
                          "Scored / tests",
                          "Accuracy",
                          "Detected / occurred",
                          "Average error",
                        ].map((label) => (
                          <TableHead key={label}>{label}</TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {journal.eventRows.map((row) => (
                        <TableRow key={row.key}>
                          <TableCell>{row.key}</TableCell>
                          <TableCell>{row.correct ?? "—"}</TableCell>
                          <TableCell>
                            {row.verifiedCount} / {row.tests}
                          </TableCell>
                          <TableCell>
                            {row.accuracy == null
                              ? "Insufficient coverage"
                              : (row.accuracy * 100).toFixed(1) + "%"}
                          </TableCell>
                          <TableCell>
                            {row.binary?.positives
                              ? row.binary.detected +
                                " / " +
                                row.binary.positives
                              : "—"}
                          </TableCell>
                          <TableCell>{row.mae?.toFixed(2) ?? "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </>
        )}
      </Panel>
      <Panel>
        <h2>Model benchmarks</h2>
        <details>
          <summary>How the benchmarks work</summary>
          <p className="note">
            Monthly walk-forward evaluation from August 2025. The NBA, ATP and
            WTA pools hold out the current season behind frozen pre-October
            profiles. The table excludes live availability, lineup, news and
            weather effects, which require prospective evaluation. Lower log
            loss, total error and Brier scores are better.
          </p>
        </details>
        <Segmented
          className="benchmark-tabs"
          labels={pools.map((p) =>
            p === "INT"
              ? "National teams"
              : p === "CLUB"
                ? "International clubs"
                : p === "NBA" || p === "ATP" || p === "WTA"
                  ? p
                  : "Domestic",
          )}
          value={pools.indexOf(state.historyPool)}
          onChange={(i) => {
            state.historyPool = pools[i];
            notify();
          }}
        />
        <div className="table-wrap">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Model</TableHead>
                <TableHead>Matches</TableHead>
                <TableHead>{court ? "Winner" : "1X2"}</TableHead>
                <TableHead>{court ? "Total error" : "Log loss"}</TableHead>
                <TableHead>Brier</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {Object.entries(stats).map(([key, raw]) => {
                const v = raw as {
                  n: number;
                  accuracy: number;
                  brier: number;
                  logLoss?: number;
                  totalMAE?: number;
                };
                return (
                  <TableRow key={key}>
                    <TableCell>{labels[key] ?? key}</TableCell>
                    <TableCell>{v.n.toLocaleString()}</TableCell>
                    <TableCell>{(v.accuracy * 100).toFixed(1)}%</TableCell>
                    <TableCell>
                      {v.totalMAE != null
                        ? v.totalMAE.toFixed(1) +
                          (court
                            ? state.historyPool === "NBA"
                              ? " pts"
                              : " gm"
                            : "")
                        : v.logLoss != null
                          ? v.logLoss.toFixed(4)
                          : "—"}
                    </TableCell>
                    <TableCell>{v.brier.toFixed(4)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
        <p className="note">
          Release {data.asOf} · v0.4.0 · {data.trainingRows.toLocaleString()}{" "}
          training results bundled. Probabilities are estimates, not guarantees.
        </p>
      </Panel>
    </div>
  );
}

function storageEstimate() {
  let total = 0;
  const parts: [string, number][] = [];
  for (const key of [
    "pv-courts",
    "pv-favorites",
    "pv-changes",
    "pv-pinned",
    "pv-checked",
    journalKey,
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
    <div className="layout settings">
      <Panel>
        <h2>Appearance</h2>
        <Segmented
          labels={["System", "Light", "Dark"]}
          value={["system", "light", "dark"].indexOf(state.appearance)}
          onChange={(i) =>
            setAppearance(
              ["system", "light", "dark"][i] as "system" | "light" | "dark",
            )
          }
        />
        <CheckButton
          checked={state.material}
          onToggle={toggleMaterial}
          label="Material 3 Expressive"
        />
        <p className="note">
          Rounder controls and cards. Choose System to follow your device
          appearance.
        </p>
      </Panel>
      <Panel>
        <div className="between">
          <h2>Local storage</h2>
          <Badge>
            {total > 1048576
              ? (total / 1048576).toFixed(2) + " MB"
              : Math.ceil(total / 1024) + " KB"}
          </Badge>
        </div>
        <details>
          <summary>Storage by category</summary>
          {parts.map(([k, n]) => (
            <div className="storage-row" key={k}>
              <span>{k.replace(/^pv-/, "").replaceAll("-", " ")}</span>
              <span>{n.toLocaleString()} B</span>
            </div>
          ))}
          <p className="note">
            Browser preferences, cached odds and timestamps and local retraining
            deltas. The release database is bundled with the app and is not
            duplicated in storage.
          </p>
        </details>
      </Panel>
      <Panel>
        <h2>Offline database</h2>{" "}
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
        {(
          [
            [
              "Results since January 2016",
              Object.values(data.results).reduce((a, r) => a + r.length, 0),
            ],
            [
              "Saved matches",
              state.favorites.size + Object.keys(state.courts.saved).length,
            ],
            [
              "Pinned slip events",
              Object.keys(state.pinned).length +
                Object.keys(state.courts.picks).length,
            ],
            ["Manual squad edits", Object.values(state.changes).flat().length],
          ] as [string, number][]
        ).map(([k, n]) => (
          <div className="storage-row" key={k}>
            <span>{k.replace(/^pv-/, "").replaceAll("-", " ")}</span>
            <strong>{Number(n).toLocaleString()}</strong>
          </div>
        ))}
        <p className="note">Release {data.asOf} · v0.4.0</p>
      </Panel>
      <Panel>
        <h2>Local retraining</h2>
        {data.runs[0] && !data.runs[0].failed ? (
          <div className="about-grid">
            <div className="about-card">
              <strong>{pct(data.runs[0].accuracy)}</strong>
              <span className="subtle">holdout 1X2 accuracy</span>
            </div>
            <div className="about-card">
              <strong>{data.runs[0].n.toLocaleString()}</strong>
              <span className="subtle">holdout matches</span>
            </div>
            <div className="about-card">
              <strong>{data.runs[0].mode}</strong>
              <span className="subtle">
                {new Date(data.runs[0].time).toLocaleString()}
              </span>
            </div>
            <div className="about-card">
              <strong>{data.runs[0].count.toLocaleString()}</strong>
              <span className="subtle">training results</span>
            </div>
          </div>
        ) : (
          <p className="note">
            No retraining run yet. The bundled release model is in use.
          </p>
        )}
        <p className="note">
          {data.runs[0]?.failed
            ? "The last run failed: " +
              data.runs[0].note +
              " Previous ratings retained."
            : (data.runs[0]?.note ?? "")}
        </p>
        <Button wide onClick={() => retrainLocal("Manual")}>
          Retrain now
        </Button>
        <p className="note">
          Downloads the current season's results per league, folds in finished
          international fixtures from the schedule, refits every pool with a
          28-day holdout and updates the form specialists. The browser rechecks
          weekly. Previous ratings stay in place until a run succeeds.
        </p>
      </Panel>
      <Panel>
        <h2>Manage data</h2>
        <Button wide onClick={clearBrowserData}>
          Clear browser preferences
        </Button>
        <p className="note">
          Remove saved matches, pinned slip events, squad edits, checked-price
          timestamps, recorded forecasts, trained ratings and appearance
          settings. The bundled model is unchanged.
        </p>
      </Panel>
    </div>
  );
}

const views: [typeof state.view, string, keyof typeof navIcons][] = [
  ["matches", "Matches", "M"],
  ["slip", "Bet slip", "S"],
  ["matchup", "Matchup", "U"],
  ["history", "History", "H"],
  ["settings", "Settings", "G"],
];

function SectionBar() {
  const [compact, setCompact] = useState(false);
  const [preview, setPreview] = useState<number>();
  const selected = views.findIndex(([view]) => state.view === view);
  useEffect(() => {
    let anchor = window.scrollY;
    function track() {
      const y = Math.max(
        0,
        Math.min(
          window.scrollY,
          document.documentElement.scrollHeight - window.innerHeight,
        ),
      );
      if (y <= 32 || Math.abs(y - anchor) > 12) {
        setCompact(y > 32 && y > anchor);
        anchor = y;
      }
    }
    window.addEventListener("scroll", track, { passive: true });
    return () => window.removeEventListener("scroll", track);
  }, []);
  function activate(index: number) {
    setCompact(false);
    setPreview(undefined);
    state.view = views[index][0];
    state.showDetail = false;
    window.scrollTo(0, 0);
    notify();
  }
  return (
    <nav className="bottom-nav" data-compact={compact} aria-label="Sections">
      <span
        aria-hidden="true"
        className="tab-indicator"
        style={{ transform: `translateX(${(preview ?? selected) * 100}%)` }}
      />
      {views.map(([view, label, icon], i) => (
        <Action
          variant="ghost"
          key={view}
          aria-current={state.view === view ? "page" : undefined}
          aria-label={label}
          className={(preview ?? selected) === i ? "active" : ""}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            setPreview(i);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const next = i + Math.floor((e.clientX - rect.left) / rect.width);
            setPreview(Math.min(views.length - 1, Math.max(0, next)));
          }}
          onPointerCancel={() => setPreview(undefined)}
          onClick={(e) => activate(e.detail === 0 ? i : (preview ?? i))}
        >
          <NavIcon kind={icon} />
          <span>{label}</span>
        </Action>
      ))}
    </nav>
  );
}

export default function App() {
  useStoreVersion();
  const data = getData();
  const [page, showPage] = useState<Game | undefined>(
    () => history.state?.court,
  );
  const [sport, select] = useState(() =>
    page ? sports.indexOf(page.sport) : 0,
  );
  const [lab, selectLab] = useState(0);
  function openPage(g: Game) {
    history.pushState(
      { court: g, view: state.view, scroll: window.scrollY },
      "",
      "#match/" + encodeURIComponent(g.id),
    );
    showPage(g);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    function pop() {
      const game = history.state?.court as Game | undefined;
      if (game) {
        if (game.id.startsWith("lab:")) {
          selectLab(sports.indexOf(game.sport));
          state.view = "matchup";
        } else {
          select(sports.indexOf(game.sport));
          state.view = "matches";
        }
      }
      showPage(game);
      notify();
    }
    window.addEventListener("popstate", pop);
    if (history.state?.court) pop();
    return () => window.removeEventListener("popstate", pop);
  }, []);
  useEffect(() => {
    if (page && state.view !== history.state?.view) {
      showPage(undefined);
      history.replaceState(null, "", location.pathname + location.search);
    }
  }, [state.view, page]);
  const closePage = () => {
    const y = history.state?.scroll ?? 0;
    history.back();
    setTimeout(() => window.scrollTo(0, y), 100);
  };
  const [refresh, reload] = useState(0);
  const court = state.view === "matches" ? sports[sport] : "Football";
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
        recordForecasts(model, Date.now());
        state.day = scheduleDays()[0];
        state.status = "";
        notify();
        setReady(true);
        maybeAutoRetrain();
      })
      .catch((error) => {
        setLoadError(error instanceof Error ? error.message : String(error));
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
          <img className="mark" src={mark} alt="" />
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
  return (
    <div id="app">
      <header className="topbar">
        <div className="brand">
          <img src={mark} alt="" width="42" height="42" />
          Parisport Vision
        </div>
        <Action
          variant="ghost"
          className="refresh"
          title="Refresh fixtures"
          aria-label="Refresh fixtures"
          disabled={court === "Football" && state.refreshing}
          onClick={() =>
            court === "Football" ? void refreshFixtures() : reload((n) => n + 1)
          }
        >
          <RefreshCw size={18} />
        </Action>
      </header>
      {court === "Football" && state.status && (
        <div
          role="status"
          className={state.warning ? "status error" : "status"}
        >
          {state.status}
        </div>
      )}
      <main id="view" key={state.view}>
        {page && (
          <CourtPage
            key={page.id}
            game={page}
            refresh={refresh}
            close={closePage}
          />
        )}
        <div hidden={!!page} className="view-body">
          {state.view !== "matches" && (
            <h1 className="page-title">
              {views.find(([k]) => k === state.view)?.[1]}
            </h1>
          )}
          {state.view === "matches" ? (
            <>
              <div
                className={
                  "sport-switch" +
                  (court === "Football" && state.showDetail
                    ? " viewing-game"
                    : "")
                }
              >
                <Segmented
                  labels={[...sports]}
                  value={sport}
                  onChange={select}
                />
              </div>
              {court === "Football" ? (
                <Matches />
              ) : (
                <Courts
                  key={court}
                  sport={court}
                  refresh={refresh}
                  openPage={openPage}
                />
              )}
            </>
          ) : state.view === "slip" ? (
            <>
              <div className="sport-switch">
                <Segmented
                  labels={modes}
                  value={slipMode(state.courts)}
                  onChange={(i) => saveCourts(selectMode(state.courts, i))}
                />
              </div>
              {state.courts.mixed && (
                <p className="note mixed-note">
                  Mixed slip · all three sports share one assessment. The odds
                  filter applies to football only.
                </p>
              )}
              <CourtPicks />
              {state.courts.sport ? (
                <SportBuilder
                  key={state.courts.sport}
                  sport={state.courts.sport}
                />
              ) : (
                <Slip />
              )}
            </>
          ) : state.view === "matchup" ? (
            <>
              <div className="sport-switch">
                <Segmented
                  labels={[...sports]}
                  value={lab}
                  onChange={selectLab}
                />
              </div>
              {lab === 0 ? (
                <Matchup />
              ) : (
                <CourtLab
                  key={lab}
                  basketball={lab === 1}
                  openPage={openPage}
                />
              )}
            </>
          ) : state.view === "history" ? (
            <History />
          ) : (
            <Settings />
          )}
        </div>
      </main>
      <SectionBar />
    </div>
  );
}
