import { usePickStatus } from "@vision/model/useCourtSlip";
import { PlayerTable, Tactics } from "./DataViews";
import { tactics } from "@vision/model/courtDetail";
import type { Game } from "@vision/model/courts";
import { MatchReport } from "./MatchReport";
import { Fragment, useState } from "react";
import { Star, X } from "lucide-react";
import {
  type CourtSport,
  type Side,
  pickWinner,
  score,
  tennisRankLabel,
  marketsOpen,
  when,
} from "@vision/model/courts";
import { filters, useCourts } from "@vision/model/useCourts";
import { state, saveCourts } from "../store";
import { shortDay } from "../util";
import {
  Badge,
  Button,
  Input,
  Panel,
  Segmented,
  Select,
  SelectItem,
} from "./ui";
import { Button as Action } from "./ui/button";

function Mark({ side }: { side: Side }) {
  const [failed, fail] = useState(false);
  return side.logo && !failed ? (
    <img className="crest" alt="" src={side.logo} onError={() => fail(true)} />
  ) : (
    <span className="court-mark">
      {side.name
        .split(" ")
        .map((w) => w[0])
        .slice(0, 2)
        .join("")}
    </span>
  );
}
function TennisRank({ tour, side }: { tour: Game["tour"]; side: Side }) {
  const label = tennisRankLabel(tour, side);
  return label ? <small className="tennis-rank">{label}</small> : null;
}

export function Courts({
  sport,
  refresh,
  openPage,
}: {
  sport: CourtSport;
  refresh: number;
  openPage: (g: Game) => void;
}) {
  const b = useCourts(sport, state.courts, saveCourts, refresh);
  return (
    <section className="court-board stack">
      <div className="between">
        <div>
          <p className="eyebrow">
            {sport === "Basketball" ? "NBA" : "ATP & WTA singles"} ·{" "}
            {b.archive ? "Archive" : "ESPN"}
          </p>
          <h1>{sport}</h1>
        </div>
        <Badge>
          {b.total} {b.total === 1 ? "match" : "matches"}
        </Badge>
      </div>
      <Panel className="court-filters">
        <Segmented labels={filters} value={b.filter} onChange={b.change} />
        {b.archive && sport === "Tennis" && (
          <>
            <Segmented
              labels={["All reports", "With point log"]}
              value={+b.charted}
              onChange={(i) => b.onlyPoints(!!i)}
            />
            <p className="note">
              Dates show tournament start unless a point log supplies the match
              date.
            </p>
          </>
        )}
        <div className="between">
          <Input
            aria-label="Search fixtures"
            placeholder="Search fixtures"
            value={b.query}
            onChange={(e) => b.search(e.target.value)}
          />
          <Select
            value={b.date || "all"}
            onValueChange={(v) => b.setDate(v === "all" ? "" : v)}
            aria-label="Match date"
          >
            <SelectItem value="all">All dates</SelectItem>
            {b.days.map((d) => (
              <SelectItem key={d} value={d}>
                {shortDay(d)}
              </SelectItem>
            ))}
          </Select>
        </div>
      </Panel>
      {b.loading ? (
        <p role="status">Loading ESPN fixtures…</p>
      ) : b.warning ? (
        <div role="status" className="between">
          <span>{b.warning}</span>
          <Button onClick={b.retry}>Retry</Button>
        </div>
      ) : null}
      {!b.loading && !b.games.length && <Panel>{b.empty}</Panel>}
      <div className="court-grid">
        {b.games.map((g) => {
          const names = g.sides.map((p) => p.name).join(" vs ");
          const [date, time] = when(g).split(" · ");
          const nba = g.tour === "NBA";
          const scheduled = g.state === "scheduled";
          return (
            <section key={g.id}>
              <article className="ticket">
                <Action
                  variant="ghost"
                  className="save"
                  aria-label={(b.saved(g) ? "Unsave " : "Save ") + names}
                  aria-pressed={b.saved(g)}
                  onClick={() => b.toggle(g)}
                >
                  <Star fill={b.saved(g) ? "currentColor" : "none"} />
                </Action>
                <Action
                  variant="ghost"
                  className="ticket-open"

                  aria-label={"Open " + names}
                  onClick={() => openPage(g)}
                >
                  <span className="duel">
                    {g.sides.map((p, i) => (
                      <Fragment key={p.id}>
                        {i === 1 && <b>VS</b>}
                        <span>
                          <Mark side={p} />
                          {p.name}
                          <TennisRank tour={g.tour} side={p} />
                        </span>
                      </Fragment>
                    ))}
                  </span>
                  <span className="stub">
                    <span>
                      {g.tour}
                      <small>
                        {nba
                          ? g.venue || "Basketball"
                          : g.title.split(" · ")[1]}
                      </small>
                    </span>
                    <span>
                      <strong>
                        {scheduled
                          ? time || "TBC"
                          : nba && g.sides.every((p) => p.points != null)
                            ? g.sides.map((p) => p.points).join(" : ")
                            : g.status}
                      </strong>
                      <small>{date}</small>
                    </span>
                    <span>
                      {scheduled
                        ? "Analysis"
                        : nba
                          ? score(g, b.now)
                          : score(g, b.now).split(" · ").at(-1)}
                      <small>
                        {nba
                          ? g.sides
                              .map((p) => p.record ?? "")
                              .filter(Boolean)
                              .join(" · ")
                          : g.title.split(" · ")[2]}
                      </small>
                    </span>
                  </span>
                </Action>
              </article>
            </section>
          );
        })}
      </div>
      {b.games.length < b.total && (
        <Button onClick={b.more}>
          More results · {b.games.length} of {b.total}
        </Button>
      )}
    </section>
  );
}

export function CourtPage({
  game,
  refresh,
  close,
}: {
  game: Game;
  refresh: number;
  close: () => void;
}) {
  const b = useCourts(game.sport, state.courts, saveCourts, refresh, game);
  const g = b.selectedGame ?? game,
    nba = g.tour === "NBA",
    d = b.details(g),
    a = d.analysis;
  return (
    <div className="court-page stack">
      <div className="between">
        <Button onClick={close}>
          ← {g.id.startsWith("lab:") ? "Matchup" : g.sport}
        </Button>
        <small>{g.id.startsWith("lab:") ? "Simulation" : when(g)}</small>
        {!g.id.startsWith("lab:") && (
          <Action
            variant="ghost"
            size="icon"
            aria-label={b.saved(g) ? "Unsave match" : "Save match"}
            aria-pressed={b.saved(g)}
            onClick={() => b.toggle(g)}
          >
            <Star fill={b.saved(g) ? "currentColor" : "none"} />
          </Action>
        )}
      </div>
      {g.state !== "final" && (
        <div className="match-hero">
          {g.sides.map((p, i) => (
            <Fragment key={p.id}>
              {i === 1 && <h2>{g.state === "scheduled" ? "VS" : g.status}</h2>}
              <div>
                <Mark side={p} />
                <strong>{p.name}</strong>
                <TennisRank tour={g.tour} side={p} />
              </div>
            </Fragment>
          ))}
        </div>
      )}
      <div className="court-detail stack">
        <div className="between">
          <strong>{g.title}</strong>
          <span className="note">
            {d.snapshot ? "Saved snapshot" : g.venue}
          </span>
        </div>
        {a && (
          <Segmented
            labels={d.sections}
            value={d.section}
            onChange={d.changeSection}
          />
        )}
        {a && d.scenario > 0 && (
          <div className="between">
            <Badge>Scenario · {d.options[d.scenario]}</Badge>
            <Button onClick={() => d.simulate(0)}>Reset scenario</Button>
          </div>
        )}
        {a &&
          nba &&
          (d.section === 0 || d.section === 2) &&
          d.choices.some((p) => p.length > 0) && (
            <div className="court-events">
              {d.choices.map((pool, i) =>
                pool.length ? (
                  <div key={i} className="min-w-0">
                    <span className="note">{g.sides[i].name}</span>
                    <Select
                      aria-label={"Choose player · " + g.sides[i].name}
                      value={d.players[i] || "auto"}
                      onValueChange={(id) =>
                        d.choose(i, id === "auto" ? "" : id)
                      }
                    >
                      <SelectItem value="auto">Auto · lead scorer</SelectItem>
                      {pool.map((x) => (
                        <SelectItem key={x.id} value={x.id}>
                          {x.name}
                          {x.status ? " · " + x.status : ""}
                        </SelectItem>
                      ))}
                    </Select>
                  </div>
                ) : null,
              )}
            </div>
          )}
        {d.selecting && <p role="status">Checking player game logs…</p>}
        {g.state === "final" && <MatchReport key={g.id} game={g} />}
        {g.state !== "final" && (!a || d.section === 0 || d.section === 3) && (
          <>
            {a && d.section === 3 && (
              <div className="court-options">
                {d.options.map((o, i) => (
                  <Button
                    key={o}
                    aria-pressed={d.scenario === i}
                    variant={d.scenario === i ? "primary" : undefined}
                    onClick={() => d.simulate(i)}
                  >
                    {o}
                  </Button>
                ))}
              </div>
            )}
            {d.percent && (
              <div className="court-split">
                {d.percent.map((v, i) => (
                  <div key={i}>
                    <strong>{v}%</strong> {g.sides[i].name}
                  </div>
                ))}
                <div className="court-track">
                  <span style={{ width: d.percent[0] + "%" }} />
                </div>
              </div>
            )}
            {a?.score && (
              <div className="between">
                <h2>{nba ? "Median score" : "Most likely sets"}</h2>
                <h2>{a.score}</h2>
              </div>
            )}
            {!!a?.flow.length && (
              <div className="court-flow">
                <p className="note">
                  {nba
                    ? "Lead after quarter · grey = tied"
                    : "Set winner · grey = not played"}
                </p>
                {a.flow.map((f) => (
                  <div key={f.label}>
                    <span>{f.label}</span>
                    <strong>{Math.round(f.left * 100)}%</strong>
                    <span className="course">
                      <span style={{ width: f.left * 100 + "%" }} />
                      <span style={{ width: f.right * 100 + "%" }} />
                    </span>
                    <strong>{Math.round(f.right * 100)}%</strong>
                  </div>
                ))}
              </div>
            )}
            {!!a?.ranges.length && (
              <div>
                <div className="court-values note">
                  <span>Projection</span>
                  <span>Low</span>
                  <span>Mid</span>
                  <span>High</span>
                </div>
                {a.ranges.map((r) => (
                  <div key={r.label} className="court-values">
                    <span>{r.label}</span>
                    {r.band.map((v, i) => (
                      <strong key={i}>{v}</strong>
                    ))}
                  </div>
                ))}
              </div>
            )}
            {!d.snapshot && <p className="note">{d.explanation}</p>}
            {a?.context.map((t) => (
              <p className="note" key={t}>
                {t}
              </p>
            ))}
            {d.loadingPlayers && (
              <p role="status">Checking rotations and availability…</p>
            )}
            {a?.warnings.map((t) => (
              <p key={t} className="court-warning">
                {t}
              </p>
            ))}
            {!a?.wins.length &&
              g.sides.map((p, i) => (
                <p key={p.id} className="note">
                  {p.name} · {d.stats[i].notes}
                </p>
              ))}
            {d.canPick && !d.scenario && (
              <div className="court-options">
                {g.sides.map((p) => (
                  <Button
                    key={p.id}
                    variant={d.winner === p.name ? "primary" : undefined}
                    onClick={() => d.pick(p.name)}
                  >
                    {d.winner === p.name
                      ? "Remove from slip"
                      : "Pin winner · " + p.name}
                  </Button>
                ))}
              </div>
            )}
          </>
        )}
        {a && (d.section === 1 || d.section === 3) && (
          <>
            <div>
              <div className="court-compare">
                <strong>{g.sides[0].name}</strong>
                <span>{nba ? "NBA" : g.tour}</span>
                <strong>{g.sides[1].name}</strong>
              </div>
              {[...a.periods, ...(d.section === 1 ? a.metrics : [])].map(
                (m) => (
                  <div className="court-compare" key={m.label}>
                    <strong>{m.values[0]}</strong>
                    <span>{m.label}</span>
                    <strong>{m.values[1]}</strong>
                  </div>
                ),
              )}
            </div>
            {d.section === 1 &&
              g.sides.map((p, i) => (
                <div key={p.id}>
                  <h2>{p.name}</h2>
                  {a.rows[i].slice(0, 5).map(({ game, side, opp }) => (
                    <div className="court-history" key={game.id}>
                      <span>{when(game).split(" · ")[0]}</span>
                      <Mark side={opp} />
                      <span>{opp.name}</span>
                      <strong>
                        {side.winner ? "W" : "L"}{" "}
                        {nba
                          ? side.points + "–" + opp.points
                          : side.periods
                              .map((v, j) => v + "–" + opp.periods[j])
                              .join(" ")}
                      </strong>
                    </div>
                  ))}
                  <PlayerTable players={a.rotation[i]} />
                </div>
              ))}
          </>
        )}
        {a && d.section === 4 && (
          <Tactics boards={tactics(g, a)} names={g.sides.map((s) => s.name)} />
        )}
        {a && d.section === 2 && (
          <>
            <p className="note">
              {g.state === "live" && (a.live ?? "Pre-match baseline · ")}
              {d.scenario
                ? "Scenario only · Return to Baseline or Auto to pin."
                : "One pick per match · Simulated lines, no bookmaker prices."}
            </p>
            {!a.markets.length && <p>{a.warnings.join(" ")}</p>}
            {d.lines.map((l) => (
              <div key={l.label} className="court-line">
                <div className="between">
                  <strong>{l.label}</strong>
                  <div>
                    <Action
                      variant="ghost"
                      size="icon"
                      aria-label={"Lower " + l.label}
                      disabled={l.at <= 0.5}
                      onClick={() => d.adjust(l.label, l.at - 1)}
                    >
                      −
                    </Action>
                    <strong>{l.at}</strong>
                    <Action
                      variant="ghost"
                      size="icon"
                      aria-label={"Raise " + l.label}
                      onClick={() => d.adjust(l.label, l.at + 1)}
                    >
                      +
                    </Action>
                  </div>
                </div>
                <div className="court-events">
                  {l.options.map((o) => (
                    <Button
                      key={o.label}
                      aria-label={o.label}
                      disabled={!d.canPick || !!d.scenario}
                      variant={
                        d.selectedEvent === o.label ? "primary" : undefined
                      }
                      style={{
                        backgroundImage:
                          "linear-gradient(90deg, var(--pick-fill) " +
                          o.percent +
                          "%, transparent 0)",
                      }}
                      onClick={() => d.event(o.label, o.percent / 100)}
                    >
                      <span>
                        {d.selectedEvent === o.label ? "✓ " : "+ "}
                        {o.side}
                      </span>
                      <strong>{o.percent}%</strong>
                    </Button>
                  ))}
                </div>
              </div>
            ))}
            <div className="court-events">
              {a.markets.map((m) => (
                <Button
                  key={m.label}
                  disabled={!d.canPick || !!d.scenario}
                  variant={d.selectedEvent === m.label ? "primary" : undefined}
                  style={{
                    backgroundImage:
                      "linear-gradient(90deg, var(--pick-fill) " +
                      100 * m.p +
                      "%, transparent 0)",
                  }}
                  onClick={() => d.event(m.label, m.p)}
                >
                  <span>
                    {d.selectedEvent === m.label ? "✓ " : "+ "}
                    {m.label}
                  </span>
                  <strong>{Math.round(m.p * 100)}%</strong>
                </Button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
export function CourtPicks() {
  usePickStatus(state.courts, saveCourts, state.now);
  const picks = Object.values(state.courts.picks).filter(
    (p) => !state.courts.sport || p.game.sport === state.courts.sport,
  );
  if (!picks.length) return null;
  return (
    <section className="court-board">
      <Panel>
        <h2>{state.courts.sport ?? "Basketball & tennis"}</h2>
        <p className="note">
          {state.courts.mixed
            ? "Included in mixed slip when active and estimated."
            : "Separate by sport · Choose Mixed to combine picks."}
        </p>
        {picks.map(({ game, winner, market, probability }) => (
          <div key={game.id} className="between">
            <div>
              <strong>
                {game.tour} · {winner}
                {market ? "" : " to win"}
                {probability != null
                  ? " · " + Math.round(probability * 100) + "%"
                  : " · No estimate, excluded"}
              </strong>
              <p className="note">
                {game.sides.map((p) => p.name).join(" vs ")} · {when(game)}
                {marketsOpen(game) ? "" : " · Closed, excluded"}
              </p>
            </div>
            <Action
              variant="ghost"
              size="icon"
              aria-label={"Remove " + winner}
              onClick={() => saveCourts(pickWinner(state.courts, game))}
            >
              <X />
            </Action>
          </div>
        ))}
      </Panel>
    </section>
  );
}
