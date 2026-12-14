import { MatchReport } from "./MatchReport";
import { Fragment, useState } from "react";
import { Star, X } from "lucide-react";
import {
  type CourtSport,
  type Side,
  pickWinner,
  score,
  upcoming,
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
export function Courts({
  sport,
  refresh,
}: {
  sport: CourtSport;
  refresh: number;
}) {
  const b = useCourts(sport, state.courts, saveCourts, refresh);
  return (
    <section className="court-board stack">
      <div className="between">
        <div>
          <p className="eyebrow">
            {sport === "Basketball" ? "NBA" : "ATP & WTA singles"} · ESPN
          </p>
          <h1>{sport}</h1>
        </div>
        <Badge>
          {b.games.length} {b.games.length === 1 ? "match" : "matches"}
        </Badge>
      </div>
      <Panel>
        <Segmented labels={filters} value={b.filter} onChange={b.change} />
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
        {b.games.map((g, index) => {
          const open = b.open === g.id;
          const d = open ? b.details(g) : null;
          const a = d?.analysis;
          const names = g.sides.map((p) => p.name).join(" vs ");
          const [date, time] = when(g).split(" · ");
          const nba = g.tour === "NBA";
          const scheduled = g.state === "scheduled";
          return (
            <section key={g.id} className={open ? "court-expanded" : ""}>
              <article
                className={
                  "ticket " + (open || (!b.open && !index) ? "chosen" : "")
                }
              >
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
                  aria-expanded={open}
                  aria-label={(open ? "Close " : "Open ") + names}
                  onClick={() => b.expand(open ? "" : g.id)}
                >
                  <span className="duel">
                    {g.sides.map((p, i) => (
                      <Fragment key={p.id}>
                        {i === 1 && <b>VS</b>}
                        <span>
                          <Mark side={p} />
                          {p.name}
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
                        ? open
                          ? "Close"
                          : "Analysis"
                        : score(g, b.now)}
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
              {d && (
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
                  {a &&
                    nba &&
                    d.section !== 1 &&
                    d.choices.some((p) => p.length > 0) && (
                      <div className="court-events">
                        {d.choices.map((pool, i) =>
                          pool.length ? (
                            <div key={i} className="min-w-0">
                              <span className="note">{g.sides[i].name}</span>
                              <Select
                                aria-label={
                                  "Choose player · " + g.sides[i].name
                                }
                                value={d.players[i] || "auto"}
                                onValueChange={(id) =>
                                  d.choose(i, id === "auto" ? "" : id)
                                }
                              >
                                <SelectItem value="auto">
                                  Auto · lead scorer
                                </SelectItem>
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
                  {d.selecting && (
                    <p role="status">Checking player game logs…</p>
                  )}
                  {g.state === "final" && <MatchReport key={g.id} game={g} />}
                  {g.state !== "final" &&
                    (!a || d.section === 0 || d.section === 3) && (
                      <>
                        {a && d.section === 3 && (
                          <div className="court-options">
                            {d.options.map((o, i) => (
                              <Button
                                key={o}
                                aria-pressed={d.scenario === i}
                                variant={
                                  d.scenario === i ? "primary" : undefined
                                }
                                onClick={() => d.simulate(i)}
                              >
                                {o}
                              </Button>
                            ))}
                          </div>
                        )}
                        {a && d.scenario > 0 && (
                          <Badge>Scenario · {d.options[d.scenario]}</Badge>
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
                                  <span
                                    style={{ width: f.right * 100 + "%" }}
                                  />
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
                          <p role="status">
                            Checking rotations and availability…
                          </p>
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
                                variant={
                                  d.winner === p.name ? "primary" : undefined
                                }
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
                        {[
                          ...a.periods,
                          ...(d.section === 1 ? a.metrics : []),
                        ].map((m) => (
                          <div className="court-compare" key={m.label}>
                            <strong>{m.values[0]}</strong>
                            <span>{m.label}</span>
                            <strong>{m.values[1]}</strong>
                          </div>
                        ))}
                      </div>
                      {d.section === 1 &&
                        g.sides.map((p, i) => (
                          <div key={p.id}>
                            <h2>{p.name}</h2>
                            {a.rows[i]
                              .slice(0, 5)
                              .map(({ game, side, opp }) => (
                                <div className="court-history" key={game.id}>
                                  <span>{when(game).split(" · ")[0]}</span>
                                  <Mark side={opp} />
                                  <span>{opp.name}</span>
                                  <strong>
                                    {side.winner ? "W" : "L"}{" "}
                                    {nba
                                      ? side.points + "–" + opp.points
                                      : side.periods
                                          .map(
                                            (v, j) => v + "–" + opp.periods[j],
                                          )
                                          .join(" ")}
                                  </strong>
                                </div>
                              ))}
                            {a.players[i].map((t) => (
                              <p className="court-player" key={t}>
                                {t}
                              </p>
                            ))}
                          </div>
                        ))}
                    </>
                  )}
                  {a && d.section === 2 && (
                    <>
                      <p className="note">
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
                                  d.selectedEvent === o.label
                                    ? "primary"
                                    : undefined
                                }
                                onClick={() => d.event(o.label)}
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
                            variant={
                              d.selectedEvent === m.label
                                ? "primary"
                                : undefined
                            }
                            onClick={() => d.event(m.label)}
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
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}

export function CourtPicks() {
  const picks = Object.values(state.courts.picks);
  if (!picks.length) return null;
  return (
    <section className="court-board">
      <Panel>
        <h2>Court picks</h2>
        <p className="note">
          Saved at selection · No prices. Excluded from football totals.
        </p>
        {picks.map(({ game, winner, market }) => (
          <div key={game.id} className="between">
            <div>
              <strong>
                {game.tour} · {winner}
                {market ? "" : " to win"}
              </strong>
              <p className="note">
                {game.sides.map((p) => p.name).join(" vs ")} · {when(game)}
                {upcoming(game, state.now) ? "" : " · Check status"}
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
