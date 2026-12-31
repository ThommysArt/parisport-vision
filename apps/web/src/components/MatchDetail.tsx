import { leadRiskNote } from "@vision/model/leadPaths";
import { matchResult, priceNote } from "@vision/model/priceModel";
import { PlayerTable } from "./DataViews";
import { footballRows } from "@vision/model/playerTable";
import { MatchReport } from "./MatchReport";
import { Checkbox } from "@/components/ui/checkbox";
import { Button as Action } from "@/components/ui/button";
import { SelectItem } from "@/components/ui/select";
import { Star, Shirt } from "lucide-react";
import { formationRows } from "@vision/model/formation";
import { useEffect, useState } from "react";
import type { Fixture } from "@vision/model";
import { halftimeScenarios } from "@vision/model/halftime";
import { footballLinks } from "@vision/model/playerScenarios";
import { playerEvents } from "@vision/model/events";
import { scorer } from "@vision/model";
import type { EventGame } from "@vision/model/feeds";
import type { Absence } from "@vision/model/context";
import { momentum, projection } from "@vision/model/context";
import { analogues, simulate } from "@vision/model/specialists";
import { selection, eventChoices } from "@vision/model/slip";
import { DAY } from "@vision/model/fit";
import {
  state,
  getData,
  notify,
  ensureLab,
  labKey,
  updateLab,
  resetLab,
  pinEvent,
  removeAbsence,
  applyAbsence,
  liveFeed,
  ensureLive,
  enrichGame,
  freshFor,
  toggleFavorite,
  type DetailTarget,
  type LabParams,
} from "../store";
import { pct, number, signed, dayLabel, timeLabel } from "../util";
import { Button, Panel, Segmented, Field, Input, Select } from "./ui";
import { TeamMark, DecisionBadge, ResultRow, Stat } from "./bits";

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

const descriptions: Record<string, string> = {
  Publish: "The checks found no blocking issue. Outcomes remain uncertain.",
  Qualify: "Read the caveats before using this forecast.",
  Wait: "Check again when starting lineups arrive. Excluded from automatic picks.",
  Reconsider: "Material risk detected. Compare alternative scenarios.",
  Abstain: "Conflicting or incomplete evidence. Excluded from automatic picks.",
};

function outlook(target: DetailTarget) {
  const team = target.forecast.m.result;
  if (target.kind !== "game")
    return { result: team, price: undefined, combined: undefined };
  const { game } = target;
  return matchResult(
    game,
    team,
    getData()?.checked[game.at.slice(0, 10)],
    state.now,
    !!state.changes[game.id]?.length,
    target.forecast.surprises,
  );
}
function Review({ target }: { target: DetailTarget }) {
  const r = target.forecast;
  const { price, combined } = outlook(target);
  const leadNote = r.expert?.league.dynamic
    ? leadRiskNote(
        r.m,
        r.sides.map((s) => s.team),
      )
    : undefined;
  const warnings = r.warnings.length ? (
    r.warnings.map((w, i) => (
      <div key={i} className={`warning ${w.level.toLowerCase()}`}>
        <strong>{w.title}</strong>
        <span>{w.detail}</span>
        <span className="subtle">
          {w.market} · {w.level}
        </span>
      </div>
    ))
  ) : (
    <p className="subtle">No material warnings. This is not a guarantee.</p>
  );
  const rows: [string, number[] | undefined][] = [
    ["Team ratings", r.base.result],
    ["Form & strength", r.challenger?.result],
    ["Boosted trees", r.trees?.result],
    ["With context", r.m.result],
    ["Price model", price],
    ["Combined", combined],
  ];
  return (
    <>
      <Panel>
        <div className="between" style={{ marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0 }}>Assessment</h2>
          </div>
          <DecisionBadge decision={r.decision} warnings={r.warnings} />
        </div>
        <p className="subtle">{descriptions[r.decision] ?? ""}</p>
        <div style={{ display: "grid", gap: 8 }}>{warnings}</div>
      </Panel>
      <Panel>
        <h2>Forecasts</h2>
        <div className="result-row subtle">
          <span>Model</span>
          <span>Home</span>
          <span>Draw</span>
          <span>Away</span>
        </div>
        {rows
          .filter(([, p]) => p)
          .map(([label, p]) => (
            <ResultRow key={label} label={label} p={p!} />
          ))}
        {price && (
          <p className="note">{priceNote(r.m.result, price, combined)}</p>
        )}
        {leadNote && <p className="note">{leadNote}</p>}
        {r.ratingsOnly ? (
          <p className="note">
            National teams combine goal ratings with opponent-adjusted margins
            when available. Form is an independent check.
          </p>
        ) : null}
        {r.trees ? (
          <p className="note">
            {r.useTrees
              ? r.clubMargin === undefined
                ? "International clubs use boosted trees with context."
                : "The club forecast combines boosted trees, scoring rates and opponent strength across domestic and international games."
              : "Boosted trees compare patterns across competitions. This model is being evaluated separately here."}
          </p>
        ) : null}
        {r.risk !== undefined ? (
          <p className="note">
            Estimated risk that the form model’s favored side fails to win ·{" "}
            {pct(r.risk)}. Experimental, learned from earlier matches.
          </p>
        ) : null}
      </Panel>
      {r.reports.length ? (
        <Panel>
          <h2>Club news</h2>
          <p className="note">
            Recent ESPN reports tagged to either team. Headlines can include
            speculation. They have no direct effect on probabilities.
          </p>
          {r.reports.map((item, i) => (
            <a
              key={i}
              className="news-link"
              href={item.url}
              target="_blank"
              rel="noreferrer"
            >
              <span className="subtle">
                {dayLabel(item.published)} · {item.topic}
              </span>
              <strong>{item.title} ↗</strong>
            </a>
          ))}
        </Panel>
      ) : null}
      {r.venue ? (
        <Panel>
          <h2>{r.venue.city}</h2>
          {r.venue.distance !== undefined ? (
            <p className="note">
              Approx. {r.venue.distance.toLocaleString()} km from the away
              team’s usual home city. Actual travel can differ.
            </p>
          ) : null}
          <p className="note">
            {r.weather
              ? `Kickoff forecast · ${r.weather.temp} °C · ${r.weather.rain} mm rain · ${r.weather.wind} km/h wind · Open-Meteo`
              : "Kickoff weather unavailable"}
          </p>
        </Panel>
      ) : null}
    </>
  );
}

function Attack({ target }: { target: DetailTarget }) {
  const data = getData();
  const fixture = targetFixture(target);
  const game = target.kind === "game" ? target.game : undefined;
  useEffect(() => {
    if (game) {
      ensureLive(game);
      enrichGame(game);
    }
  }, [game?.id]);
  if (!data) return null;
  const r = target.forecast;
  const rates = [r.m.home, r.m.away];
  const league = data.leagues[fixture.league];
  const projectionByTeam = projection(
    fixture,
    data.context,
    rates,
    league?.firstHalf ?? 0.45,
  );
  const feed = game ? liveFeed(game)?.feed : undefined;
  const feedError = game ? liveFeed(game)?.error : false;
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
    const h = Math.abs(value) * 40;
    const cls = value >= 0 ? "mh" : "ma";
    return (
      <i
        key={i}
        className={`${cls} ${actual ? "actual" : "projected"}`}
        style={{
          left: (i / 90) * 100 + "%",
          height: h.toFixed(2) + "%",
        }}
      />
    );
  });
  const windows = simulation
    ? simulation.windows
        .map((w, i) => ({ w, i }))
        .filter(({ i }) => played < (i + 1) * 15)
        .map(({ w, i }) => (
          <div className="window-row" key={i}>
            <span>
              {Math.max(played, i * 15)}–{(i + 1) * 15}′
            </span>
            {w.map((v, j) => (
              <span className="window-cell" key={j}>
                <strong>{pct(v)}</strong>
                <i
                  style={{
                    width: (v * 100).toFixed(1) + "%",
                    background: ["var(--mint)", "var(--muted)", "var(--other)"][
                      j
                    ],
                  }}
                />
              </span>
            ))}
          </div>
        ))
    : null;
  const reportRows: [string, number[]][] = [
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
  ];
  return (
    <>
      <Panel>
        <div className="between">
          <div>
            <p className="eyebrow">Game momentum</p>
            <h2 style={{ margin: 0 }}>
              {live
                ? feed?.state === "post"
                  ? "Full time"
                  : feed?.clock || played + "′"
                : "Projection"}
            </h2>
          </div>
          {feed && feed.state !== "pre" ? (
            <strong>{feed.score.join(" – ")}</strong>
          ) : null}
        </div>
        <div className="between">
          <strong className="mint">{fixture.home}</strong>
          <strong className="other">{fixture.away}</strong>
        </div>
        {feed?.dismissals.some(Boolean) ? (
          <p className="note danger">
            Red cards · {feed.dismissals.join(" – ")}
          </p>
        ) : null}
        {simulation && feed?.state === "in" ? (
          <p className="note mint">
            Live 1X2 · {simulation.results.map(pct).join("  /  ")} · 2,000
            scenarios from the current score, clock and pressure.
          </p>
        ) : null}
        <div className="momentum" aria-label="Observed and projected momentum">
          {columns}
          {played > 0 && played < 90 ? (
            <i
              className="momentum-now"
              style={{ left: ((played / 90) * 100).toFixed(2) + "%" }}
            />
          ) : null}
          {goals.map((p, i) => (
            <i
              key={i}
              className={`momentum-goal ${p.side ? "away" : "home"}`}
              style={{
                left: Math.min(98, (p.minute / 90) * 100).toFixed(2) + "%",
              }}
              title={`${p.player} ${p.minute}′`}
            />
          ))}
        </div>
        <div className="momentum-labels">
          {["0′", "15′", "30′", "HT", "60′", "75′", "90′"].map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
        {feedError ? (
          <p className="note warn">
            Live update unavailable.{" "}
            {feed ? "Showing last known events." : "No live events shown."}
          </p>
        ) : null}
        {live ? (
          <p className="note">
            Solid bars show five-minute pressure from ESPN shots, corners and
            goals. Dots mark reported goals.{" "}
            {played < 90
              ? "The vertical line marks the latest minute. Updates every minute."
              : ""}
          </p>
        ) : null}
        {live && feed?.plays.every((p) => p.goal) ? (
          <p className="note">
            Only goals reported so far. Other attacking events may be missing.
          </p>
        ) : null}
        {played > 0 && !live ? (
          <p className="note">
            Event coverage unavailable for elapsed minutes.
          </p>
        ) : null}
        {played < 90 ? (
          <p className="note">
            Muted bars project the stronger attack in each five-minute period
            across simulated paths. The score, cards, fatigue and recent
            pressure shift the balance. These bars show relative scoring
            intensity, not a prediction of each attack.
          </p>
        ) : null}
      </Panel>
      {simulation ? (
        <Panel>
          <h2>Scoring windows</h2>
          <p className="note">
            2,000 paths using team timing, score changes, fatigue and cards.
            Each side can score in the same window.
          </p>
          <div className="window-head">
            <span>Minute</span>
            <span>Home</span>
            <span>No goal</span>
            <span>Away</span>
          </div>
          {windows}
        </Panel>
      ) : null}
      <Panel>
        <h2>Attacking report</h2>
        {reportRows.map(([label, values]) => (
          <div className="attack-row" key={label}>
            <strong className="mint">{values[0].toFixed(2)}</strong>
            <span>{label}</span>
            <strong className="other">{values[1].toFixed(2)}</strong>
            <div className="attack-bar">
              <i className="mint" style={{ flex: values[0] }} />
              <i className="other" style={{ flex: values[1] }} />
            </div>
          </div>
        ))}
        <p className="note">
          Experimental · {data.context.profiles[fixture.home]?.games || 0}{" "}
          home-team and {data.context.profiles[fixture.away]?.games || 0}{" "}
          away-team samples through {data.context.profileDate}. Sparse coverage
          leans on league averages.
        </p>
      </Panel>
    </>
  );
}

const absenceReasons = [
  "Injury",
  "Suspension",
  "International duty",
  "Other absence",
  "Available",
];

function TeamNews({
  sides,
  changesKey,
}: {
  sides: DetailTarget["forecast"]["sides"];
  changesKey: string;
}) {
  const changes = state.changes[changesKey] ?? [];
  return (
    <Panel>
      <h2>Team news & manual edits</h2>
      <p className="note">
        Context adjustments are estimates. FPL covers the Premier League.
        Transfermarkt reports cover other leagues. News may be incomplete or
        change before kickoff.
      </p>
      <form
        className="absence-form"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const name = String(data.get("name") ?? "").trim();
          if (!name) return;
          const reason = String(data.get("reason") ?? "Manual update");
          const absence: Absence = {
            team: String(data.get("team") ?? ""),
            name,
            reason,
            defender: data.get("defender") === "on",
            available: reason === "Available",
          };
          applyAbsence(changesKey, absence);
          form.reset();
        }}
      >
        <Field label="Team">
          <Select name="team" defaultValue={sides[0]?.team}>
            {sides.map((s) => (
              <SelectItem key={s.team} value={s.team}>
                {s.team}
              </SelectItem>
            ))}
          </Select>
        </Field>
        <Field label="Player">
          <Input name="name" type="text" placeholder="Player name" required />
        </Field>
        <Field label="Reason">
          <Select name="reason" defaultValue={absenceReasons[0]}>
            {absenceReasons.map((reason) => (
              <SelectItem key={reason} value={reason}>
                {reason}
              </SelectItem>
            ))}
          </Select>
        </Field>
        <label className="check wide">
          <Checkbox name="defender" value="on" /> Defender or goalkeeper
        </label>
        <Button type="submit" variant="primary" wide>
          Apply to forecast
        </Button>
      </form>
      {changes.length ? (
        <div className="chip-list">
          {changes.map((c, i) => (
            <span className="chip" key={i}>
              {c.name} · {c.team} · {c.available ? "available" : "out"}
              <Action
                variant="ghost"
                type="button"
                aria-label={`Remove ${c.name}`}
                onClick={() => removeAbsence(changesKey, i)}
              >
                ×
              </Action>
            </span>
          ))}
        </div>
      ) : null}
    </Panel>
  );
}

function Teams({ target }: { target: DetailTarget }) {
  const r = target.forecast;
  const f = targetFixture(target);
  const i = state.teamSide;
  const form = r.expert?.teams[i];
  const profile = r.profiles[i];
  const xi = r.xi[i];
  const rows = formationRows(xi);
  const standings = r.standings?.[i];
  const recentRows = form
    ? form.recent.map(([d, x, y, q, against, real, known], k) => {
        const opp = form.opponents[k];
        return (
          <div className="form-row" key={k}>
            <TeamMark name={opp?.name ?? "Unknown"} />
            <span
              className={`form-score ${x > y ? "win" : x < y ? "loss" : ""}`}
            >
              {x}–{y}
            </span>
            <span className="form-op">
              <strong>{opp?.name ?? ""}</strong>
              <em>
                {opp?.venue ?? ""} ·{" "}
                {dayLabel(new Date(d * DAY + 12 * 3600000).toISOString())}
              </em>
            </span>
            <span className="subtle">
              {known
                ? (real ? "xG " : "Proxy ") +
                  q.toFixed(2) +
                  " – " +
                  against.toFixed(2)
                : "No chance data"}
            </span>
          </div>
        );
      })
    : null;
  const tactical = profile ? (
    <Panel>
      <h2>Tactical profile</h2>
      <p className="note">
        {profile.matches} sampled games through {profile.last} · last shape{" "}
        {profile.formation || "unknown"}
      </p>
      {(
        [
          ["Possession", profile.possession],
          ["Shots", profile.shots],
          ["Long balls", profile.direct],
          ["Crosses", profile.crosses],
          ["Corners", profile.corners],
          ["Saves", profile.saves],
          ["XI changes", profile.rotation],
        ] as const
      ).map(([label, v]) => (
        <Stat
          key={label}
          label={label}
          value={
            v == null ? "—" : v.toFixed(1) + (label === "Possession" ? "%" : "")
          }
        />
      ))}
      {profile.coach ? (
        <p className="note">
          Manager on {profile.coach.date} · {profile.coach.name}. Historical
          record only.
        </p>
      ) : null}
    </Panel>
  ) : null;
  const standingsPanel = standings ? (
    <Panel>
      <h2>Points scenarios</h2>
      <p className="note">
        {standings.points} points from {standings.played} matches. Points rank
        with every other team held fixed.
      </p>
      <div className="standings">
        {["Current", "Draw", "Win"].map((k, j) => (
          <div key={k}>
            <span className="subtle">{k}</span>
            <strong>
              #{[standings.rank, standings.drawRank, standings.winRank][j]}
            </strong>
          </div>
        ))}
      </div>
      <p className="note">
        Calculated from results. Excludes deductions, tiebreakers and
        split-stage rules.
      </p>
    </Panel>
  ) : null;
  const xiRows = xi.map((p) => {
    const open = state.openPlayer === p.name;
    return (
      <div className="xi" key={p.name}>
        <Action
          variant="ghost"
          className="xi-row"
          onClick={() => {
            state.openPlayer = open ? "" : p.name;
            notify();
          }}
        >
          <span className="pos">{p.position}</span>
          <span className="xi-name">{p.name}</span>
          <span className="subtle">
            {targetFixture(target).lineups ? "XI" : pct(p.chance)}
          </span>
          <span>{open ? "▾" : "▸"}</span>
        </Action>
        {open ? (
          <div className="xi-detail">
            <p className="note">
              {p.games} appearances · {p.starts} starts · {p.minutes} estimated
              minutes · {p.goals} goals · {p.assists} assists · {p.shots} shots
            </p>
            {p.links?.length ? (
              <p className="note">
                Frequent co-starters · {p.links.join(", ")}
              </p>
            ) : null}
            {p.career ? (
              <p className="note">
                Historical sample since 2016 · {p.career[0]} appearances,{" "}
                {p.career[1]} goals and {p.career[2]} assists. May overlap the
                recent sample.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  });
  return (
    <>
      <Segmented
        className="team-seg"
        labels={[f.home, f.away]}
        value={i}
        onChange={(n) => {
          state.teamSide = n;
          state.openPlayer = "";
          notify();
        }}
      />
      {!!profile?.roster.length && (
        <Panel>
          <details>
            <summary>Player stats</summary>
            <p className="note">Recent appearances · select a column to sort</p>
            <PlayerTable players={footballRows(profile.roster)} />
          </details>
        </Panel>
      )}
      {!!rows.length && (
        <Panel>
          <div className="between">
            <h2>Tactics</h2>
            <small>
              {targetFixture(target).lineups ? "Confirmed" : "Projected"} XI ·
              by role
            </small>
          </div>
          <div className="pitch">
            {rows.map((row, j) => (
              <div key={j}>
                {row.map((p) => (
                  <Action
                    variant="ghost"
                    key={p.name}
                    aria-pressed={state.openPlayer === p.name}
                    onClick={() => {
                      state.openPlayer =
                        state.openPlayer === p.name ? "" : p.name;
                      notify();
                    }}
                  >
                    <Shirt fill="currentColor" />
                    {p.name.split(" ").at(-1)}
                  </Action>
                ))}
              </div>
            ))}
          </div>
          {xi
            .filter((p) => p.name === state.openPlayer)
            .map((p) => (
              <p key={p.name}>
                {p.name} · {p.position}
              </p>
            ))}
        </Panel>
      )}
      {form ? (
        <Panel>
          <div className="between form-title">
            <h2>Recent form</h2>
            <div className="form-chips">
              {form.recent.slice(0, 5).map(([, x, y], k) => (
                <span
                  key={k}
                  className={`form-chip ${x > y ? "win" : x < y ? "loss" : ""}`}
                >
                  {x > y ? "W" : x < y ? "L" : "D"}
                </span>
              ))}
            </div>
          </div>
          <p className="note">Newest first · H home · A away · N neutral</p>
          {recentRows}
        </Panel>
      ) : null}
      {standingsPanel}
      {tactical}
      <Panel>
        <h2>
          {targetFixture(target).lineups
            ? "Confirmed XI"
            : "Projected starters"}
        </h2>
        <p className="note">
          {!xi.length
            ? "No current lineup evidence."
            : targetFixture(target).lineups
              ? "Official team sheet from the match feed."
              : "Weighted recent starts, positions and availability. Tap a player to inspect their record."}
        </p>
        {xiRows}
      </Panel>
      <TeamNews sides={r.sides} changesKey={matchKey(target)} />
    </>
  );
}

function Lab({ target }: { target: DetailTarget }) {
  const data = getData();
  useEffect(() => {
    ensureLab(target);
  }, [target]);
  const f = targetFixture(target);
  const lab = state.lab;
  if (!data || !lab || lab.key !== labKey(target)) return null;
  const p = lab.params;
  const { combined } = outlook(target);
  const before = Math.floor((Date.parse(f.at) || Date.now()) / DAY);
  const similar = analogues(target.forecast.expert, before);
  const result = lab.result;
  const setParam = (patch: Partial<LabParams>) => updateLab(patch);
  const setMinute = (minute: number) =>
    updateLab({
      minute,
      ...(minute === 0 ? { score: [0, 0] as [number, number] } : {}),
    });
  const step = (delta: number) =>
    setMinute(Math.max(0, Math.min(90, p.minute + delta)));
  const scoreStep = (side: number, delta: number) => {
    const score: [number, number] = [...p.score];
    score[side] = Math.max(0, Math.min(10, score[side] + delta));
    updateLab({ score });
  };
  const paceStep = (side: number, value: number) =>
    updateLab({
      pace: p.pace.map((v, i) => (i === side ? value : v)) as [number, number],
    });
  const minuteButtons: [string, number][] = [
    ["Kickoff", 0],
    ["30′", 30],
    ["HT", 45],
    ["60′", 60],
    ["75′", 75],
  ];
  return (
    <>
      <Panel className="lab">
        <div className="between">
          <h2>What if?</h2>
          <Button onClick={resetLab}>Reset scenario</Button>
        </div>
        <div className="lab-clock">
          <Segmented
            label="Jump to minute"
            labels={minuteButtons.map(([label]) => label)}
            value={minuteButtons.findIndex(([, v]) => v === p.minute)}
            onChange={(i) => setMinute(minuteButtons[i][1])}
          />
          <div className="stepper">
            <Button
              aria-label="Previous minute"
              variant="icon"
              disabled={p.minute <= 0}
              onClick={() => step(-1)}
            >
              −
            </Button>
            <strong>Minute {p.minute}′</strong>
            <Button
              aria-label="Next minute"
              variant="icon"
              disabled={p.minute >= 90}
              onClick={() => step(1)}
            >
              +
            </Button>
          </div>
        </div>
        <div className="lab-sides">
          {[f.home, f.away].map((team, i) => (
            <div className="score-edit" key={team}>
              <strong>{team}</strong>
              <div className="stepper">
                <Button
                  aria-label={`Remove goal for ${team}`}
                  variant="icon"
                  disabled={p.minute === 0 || p.score[i] <= 0}
                  onClick={() => scoreStep(i, -1)}
                >
                  −
                </Button>
                <strong>{p.score[i]}</strong>
                <Button
                  aria-label={`Add goal for ${team}`}
                  variant="icon"
                  disabled={p.minute === 0 || p.score[i] >= 10}
                  onClick={() => scoreStep(i, 1)}
                >
                  +
                </Button>
              </div>
              <span className="note">Scoring rate</span>
              <Segmented
                label={team + " scoring rate"}
                labels={["−25%", "Model", "+25%"]}
                value={p.pace[i]}
                onChange={(v) => paceStep(i, v)}
              />
            </div>
          ))}
        </div>
        <div className="lab-results" role="status" aria-busy={lab.pending}>
          {result ? (
            <>
              <ResultRow label="Home / Draw / Away" p={result.results} />
              <ResultRow label="Next · Home / None / Away" p={result.first} />
              <p className="note">
                Over 2.5 · {pct(result.over)} · Both score · {pct(result.both)}
              </p>
              <p className="note">
                Win after trailing from here · Home {pct(result.comeBack[0])} ·
                Away {pct(result.comeBack[1])}
              </p>
            </>
          ) : (
            "Simulating…"
          )}
        </div>
        <div className="lab-options">
          {[
            {
              label: "Red card",
              labels: ["None", "Home", "Away"],
              value: p.red,
              onChange: (red: number) => setParam({ red }),
            },
            {
              label: "Immediate pressure",
              labels: ["Home", "Balanced", "Away"],
              value: p.pulse,
              onChange: (pulse: number) => setParam({ pulse }),
            },
            {
              label: "Late fatigue · both teams",
              labels: ["Fresh", "Forecast", "Heavy"],
              value: p.load,
              onChange: (load: number) => setParam({ load }),
            },
            {
              label: "Simulation runs",
              labels: ["2k", "10k", "50k", "100k"],
              value: p.depth,
              onChange: (depth: number) => setParam({ depth }),
            },
          ].map((control) => (
            <div key={control.label}>
              <span className="note">{control.label}</span>
              <Segmented {...control} />
            </div>
          ))}
        </div>
        <p className="note">
          The scenario updates automatically and leaves the published forecast
          unchanged.
        </p>
      </Panel>
      {f.league !== "CLUB" &&
        f.league !== "INT" &&
        (p.minute === 0 || p.minute === 45) && (
          <Panel>
            <details key={p.minute} open={p.minute === 45}>
              <summary>Halftime scenarios</summary>
              <p className="note">
                Full-time chances by halftime score. Only the score changes
                here. The other controls affect the simulation above.
              </p>
              <div className="result-row subtle">
                <span>Forecast</span>
                <span>Home</span>
                <span>Draw</span>
                <span>Away</span>
              </div>
              <ResultRow
                label={combined ? "Combined · kickoff" : "Team model"}
                p={combined ?? target.forecast.m.result}
              />
              {halftimeScenarios(
                target.forecast.m,
                p.minute === 45 ? p.score : undefined,
                combined
                  ? { team: target.forecast.m.result, combined }
                  : undefined,
              ).map(({ label, p: probabilities }, i) => (
                <ResultRow
                  key={label}
                  label={
                    (i === 0 && p.minute === 45 ? "Selected · " : "") + label
                  }
                  p={probabilities}
                />
              ))}
            </details>
          </Panel>
        )}
      {similar.length ? (
        <Panel>
          <h2>Similar situations</h2>
          <p className="note">Similar strength, form, recovery and venue.</p>
          {similar.map((s, i) => (
            <div className="past-game" key={i}>
              <time dateTime={new Date(s.day * DAY).toISOString().slice(0, 10)}>
                {new Date(s.day * DAY).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "2-digit",
                  timeZone: "UTC",
                })}
              </time>
              <span title={s.home}>{s.home}</span>
              <TeamMark name={s.home} />
              <strong>{s.score.join("–")}</strong>
              <TeamMark name={s.away} />
              <span title={s.away}>{s.away}</span>
            </div>
          ))}
        </Panel>
      ) : null}
    </>
  );
}

function PinButton({
  label,
  pick,
  active,
  game,
}: {
  label: string;
  pick: ReturnType<typeof eventChoices>[number] | undefined;
  active: boolean;
  game: EventGame;
}) {
  if (!pick) return null;
  return (
    <Action
      variant="ghost"
      className={`pin ${active ? "active" : ""}`}
      onClick={() =>
        pinEvent(game.id, state.pinned[game.id] === label ? undefined : label)
      }
    >
      {active
        ? "✓ Remove"
        : state.pinned[game.id]
          ? "Replace pick"
          : "+ Add to slip"}
      <span>
        {pick.price
          ? (pick.estimated ? "Est. " : "") + pick.price.toFixed(2)
          : "Unpriced"}
      </span>
    </Action>
  );
}

function MarketRow({
  label,
  p,
  pick,
  active,
  cls = "",
  pinLabel = label,
  game,
}: {
  label: string;
  p: number;
  pick: ReturnType<typeof eventChoices>[number] | undefined;
  active: boolean;
  cls?: string;
  pinLabel?: string;
  game?: EventGame;
}) {
  return (
    <div className={`market-row ${cls}`}>
      <span className="name">{label}</span>
      <span className="price">{pct(p)}</span>
      {game ? (
        <PinButton label={pinLabel} pick={pick} active={active} game={game} />
      ) : null}
    </div>
  );
}

function Markets({ target }: { target: DetailTarget }) {
  const f = targetFixture(target);
  const r = target.forecast;
  const m = r.m;
  const game = target.kind === "game" ? target.game : undefined;
  const choices =
    game && !game.score && !game.ended
      ? eventChoices(game, r, freshFor(game), Date.parse(game.at) > state.now)
      : [];
  const find = (label: string) => choices.find((p) => p.label === label);
  const active = game ? state.pinned[game.id] : undefined;
  const option = (label: string, p: number, key = label) => (
    <MarketRow
      key={key}
      label={label}
      p={p}
      pick={find(key)}
      active={active === key}
      pinLabel={key}
      game={game}
    />
  );
  const total = state.marketTotal;
  const totalLine = total + 0.5;
  const handicap = state.marketHandicap;
  const spread = handicap - 2.5;
  const lines = [0, 1, 2, 3, 4];
  const [selectedPlayers, choose] = useState<Record<string, string>>({});
  const links =
    !game || (!game.score && !game.ended && Date.parse(game.at) > state.now)
      ? footballLinks(r.sides, [m.home, m.away], selectedPlayers)
      : {};
  const scorerRows = r.sides
    .filter((s) => s.candidates.length)
    .map(({ team, candidates, profile }) => {
      const player =
        candidates.find((p) => p.name === selectedPlayers[team]) ??
        candidates[0];
      const props = playerEvents(
        profile?.roster.find((x) => x.name === player.name),
        team === f.home ? m.home : m.away,
      ).slice(1);

      return (
        <div key={team}>
          <h3>{team}</h3>
          <Select
            aria-label={"Choose player · " + team}
            value={player.name}
            onValueChange={(name) =>
              choose((prev) => ({ ...prev, [team]: name }))
            }
          >
            {candidates.map((p) => (
              <SelectItem key={p.name} value={p.name}>
                {p.name}
                {p.bench ? " · outside XI" : ""}
              </SelectItem>
            ))}
          </Select>
          {option(
            player.name,
            scorer(player, team === f.home ? m.home : m.away),
            team + " · " + player.name + " to score",
          )}
          <p className="note">
            {player.goals} goals · {player.apps} appearances{" "}
            {player.bench
              ? " · Outside starting XI. Estimate only if playing."
              : ""}
          </p>
          {links[team] != null && (
            <p className="note">
              Simulated {team} win rate when {player.name} scores ·{" "}
              {pct(links[team])}
            </p>
          )}
          {props.map(
            ({ key, p, line }) =>
              typeof p === "number" && (
                <p key={key}>
                  If playing ·{" "}
                  {line === 1.5
                    ? "2+ shots"
                    : key === "player assists"
                      ? "1+ assists"
                      : "1+ shots on target"}{" "}
                  · {pct(p)}
                </p>
              ),
          )}
        </div>
      );
    });
  const quotes =
    game?.quotes?.length && freshFor(game) && Date.parse(game.at) > state.now
      ? [...game.quotes]
          .map((q) => ({ ...selection(game, m, q), quote: q }))
          .sort((a, b) => b.probability - a.probability)
          .map((q) => (
            <div
              className="market-row provider-price"
              key={q.label + q.quote.price}
            >
              <span className="name">{q.label}</span>
              <span className="subtle mono">
                model {pct(q.probability)} · price {q.quote.price.toFixed(2)}
              </span>
            </div>
          ))
      : null;
  return (
    <>
      {game && !game.score && !game.ended ? (
        <Panel className="market-intro">
          <h2>Add to bet slip</h2>
          <p className="note">
            One event per match. A new choice replaces the previous one. Est.
            prices use related lines when available, otherwise forecasts, with
            an assumed 5% margin. Review · {r.decision}
          </p>
          {active ? (
            <Button onClick={() => ((state.view = "slip"), notify())}>
              View bet slip →
            </Button>
          ) : null}
        </Panel>
      ) : null}
      <Panel>
        <h2>Match result</h2>
        {option(f.home + " to win", m.result[0])}
        {option("Draw", m.result[1])}
        {option(f.away + " to win", m.result[2])}
      </Panel>
      <Panel>
        <h2>Total goals</h2>
        <Segmented
          labels={lines.map((i) => number(i + 0.5, 1))}
          value={total}
          onChange={(i) => {
            state.marketTotal = i;
            notify();
          }}
        />
        {option("Over " + totalLine.toFixed(1) + " goals", m.goals[total])}
        {option("Under " + totalLine.toFixed(1) + " goals", 1 - m.goals[total])}
      </Panel>
      <Panel>
        <h2>Both teams to score</h2>
        {option("Both to score · Yes", m.both, "Both to score · Yes")}
        {option("Both to score · No", 1 - m.both, "Both to score · No")}
      </Panel>
      <Panel>
        <h2>Asian handicap · home {signed(spread)}</h2>
        <p className="note">Select the home team's handicap.</p>
        <Segmented
          labels={m.margin.map((_, i) => signed(i - 2.5))}
          value={handicap}
          onChange={(i) => {
            state.marketHandicap = i;
            notify();
          }}
        />
        {option(
          f.home + " " + (spread > 0 ? "+" : "") + spread + " handicap",
          m.margin[handicap],
        )}
        {option(
          f.away + " " + (spread < 0 ? "+" : "") + -spread + " handicap",
          1 - m.margin[handicap],
        )}
      </Panel>
      {scorerRows.length ? (
        <Panel>
          <h2>Anytime scorer estimates</h2>
          {scorerRows}
          <p className="note">
            Experimental. Assumes the player appears; based on shrunken goals
            per appearance.
          </p>
        </Panel>
      ) : null}
      <Panel>
        <h2>2UP · early payout</h2>
        <p className="note">
          Win at full time or lead by two goals at any point. Experimental,
          settlement rules vary.
        </p>
        {option(f.home + " · 2UP", m.early[0], f.home + " · 2UP")}
        <p className="note">
          Chance of a two-goal lead alone · {pct(m.lead[0])}
        </p>
        {option(f.away + " · 2UP", m.early[1], f.away + " · 2UP")}
        <p className="note">
          Chance of a two-goal lead alone · {pct(m.lead[1])}
        </p>
      </Panel>
      <Panel>
        <h2>Most likely scores</h2>
        {m.scores.map((s) => option("Score " + s.x + "–" + s.y, s.p))}
      </Panel>
      {quotes ? (
        <Panel>
          <h2>Provider prices</h2>
          {quotes}
          <p className="note">
            DraftKings prices shown when supplied by the schedule feed. The app
            does not place bets.
          </p>
        </Panel>
      ) : null}
      <p className="note">
        Probabilities are rounded independently. No outcome is guaranteed.
      </p>
    </>
  );
}

export function MatchDetail({ target }: { target: DetailTarget }) {
  // Only the header shows the result classifier. Tabs still receive
  // the original goal model for scenarios and independent comparisons.
  const r = { m: { ...target.forecast.m, result: outlook(target).result } };
  const f = targetFixture(target);
  const game = target.kind === "game" ? target.game : undefined;
  const league = getData()?.leagues[f.league];
  const fav = game ? state.favorites.has(game.id) : false;
  const started = f.at ? Date.parse(f.at) <= state.now : false;
  const tabs = ["Review", "Teams", "Simulate", "Markets"];
  const tab = state.matchTab - (game?.score ? 1 : 0);
  return (
    <>
      {game?.score ? (
        <>
          <div className="between">
            <span className="note">
              {f.tournament || league?.name} · {dayLabel(game.at)}
            </span>
            <Action
              variant="ghost"
              aria-pressed={fav}
              aria-label={fav ? "Unsave match" : "Save match"}
              onClick={() => toggleFavorite(game.id)}
            >
              <Star size={18} fill={fav ? "currentColor" : "none"} />
            </Action>
          </div>
          {tab >= 0 && (
            <div className="report-score">
              <strong>{f.home}</strong>
              <h2>{game.score.join(" : ")}</h2>
              <strong>{f.away}</strong>
            </div>
          )}
        </>
      ) : (
        <section className="match-photo">
          <div className="photo-caption">
            {f.tournament || league?.name || "Match forecast"}
          </div>
          {game && (
            <Action
              variant="ghost"
              className="save"
              aria-label={fav ? "Unsave match" : "Save match"}
              aria-pressed={fav}
              onClick={() => toggleFavorite(game.id)}
            >
              <Star size={19} fill={fav ? "currentColor" : "none"} />
            </Action>
          )}
          <div className="scoreboard">
            <div>
              <TeamMark name={f.home} />
              {f.home}
              <small>{number(r.m.home)} xG</small>
            </div>
            <div>
              <strong>{f.at ? timeLabel(f.at) : "VS"}</strong>
              <small>{f.at ? dayLabel(f.at) : "Hypothetical"}</small>
            </div>
            <div>
              <TeamMark name={f.away} />
              {f.away}
              <small>{number(r.m.away)} xG</small>
            </div>
          </div>
          <div className="outcomes">
            {r.m.result.map((p, i) => (
              <div
                key={i}
                className={p === Math.max(...r.m.result) ? "best" : ""}
              >
                <strong>{pct(p)}</strong>
                {["Home", "Draw", "Away"][i]}
                <span aria-hidden="true" style={{ width: 100 * p + "%" }} />
              </div>
            ))}
          </div>
        </section>
      )}
      {started && tab >= 0 && (
        <small>Past kickoff · estimates use current ratings</small>
      )}
      <Segmented
        label="Match sections"
        labels={game?.score ? ["Report", ...tabs] : tabs}
        value={state.matchTab}
        onChange={(i) => {
          state.matchTab = i;
          state.lab = undefined;
          notify();
        }}
      />
      {tab < 0 && game ? (
        <MatchReport key={game.id} game={game} />
      ) : tab === 0 ? (
        <>
          <div className="review-grid">
            <Review target={target} />
          </div>
          {!game?.score && <Attack target={target} />}
        </>
      ) : tab === 1 ? (
        <Teams target={target} />
      ) : tab === 2 ? (
        <Lab key={labKey(target)} target={target} />
      ) : (
        <div className="market-grid">
          <Markets target={target} />
        </div>
      )}
    </>
  );
}
