import type { Game } from "@vision/model/courts";
import type { EventGame } from "@vision/model/feeds";
import { useMatchReport } from "@vision/model/useMatchReport";
import { Button, Segmented } from "./ui";
import { Button as Action } from "./ui/button";

export function MatchReport({ game }: { game: Game | EventGame }) {
  const {
    r,
    sections,
    section,
    change,
    maximum,
    expanded,
    expand,
    loading,
    failed,
    retry,
  } = useMatchReport(game);
  return (
    <section className="game-report">
      <div className="between">
        <span className="eyebrow">{r.headline}</span>
        <span className="note">Match report</span>
      </div>
      <div className="report-score">
        <strong>{r.names[0]}</strong>
        <h2>{r.score}</h2>
        <strong>{r.names[1]}</strong>
      </div>
      {!!r.flow.length && (
        <div>
          <div className="report-chart">
            {r.flow.map((x) => (
              <div
                key={x.label}
                title={x.label + " · " + x.values.join(" – ")}
                aria-label={x.label + " · " + x.values.join(" – ")}
              >
                {x.values.map((n, i) => (
                  <div key={i}>
                    <span style={{ height: (100 * n) / maximum + "%" }} />
                  </div>
                ))}
                <small>{x.label.replace(" · ", ".")}</small>
              </div>
            ))}
          </div>
          <p className="note">{r.flowTitle}</p>
        </div>
      )}
      {r.notes.map((t, i) => (
        <p key={i} className="note">
          {t}
        </p>
      ))}
      {loading && <p role="status">Loading match data…</p>}
      {failed && (
        <div className="between">
          <p className="note">Showing available scoreboard data.</p>
          <Button onClick={retry}>Retry</Button>
        </div>
      )}
      {sections.length > 1 && (
        <Segmented labels={sections} value={section} onChange={change} />
      )}
      {sections[section] === "Stats" && (
        <div>
          {r.stats.map((s, i) => (
            <div className="court-compare" key={i}>
              <strong>{s.values[0]}</strong>
              <span>{s.label}</span>
              <strong>{s.values[1]}</strong>
            </div>
          ))}
        </div>
      )}
      {sections[section] === "Players" &&
        r.players.map((team, i) => (
          <div key={i}>
            <h3>{r.names[i]}</h3>
            {team.map((p, j) => {
              const key = i + ":" + j;
              return (
                <Action
                  key={key}
                  variant="ghost"
                  className="report-player"
                  onClick={() => expand(key)}
                  aria-expanded={key === expanded}
                >
                  <span>
                    {p.name}
                    <small>{p.role}</small>
                  </span>
                  <strong>{p.line}</strong>
                  {key === expanded && <small>{p.extra}</small>}
                </Action>
              );
            })}
          </div>
        ))}
      {sections[section] === "Timeline" &&
        r.events.map((e, i) => (
          <div key={i} className="report-event">
            <strong>{e.time}</strong>
            <span>{e.text}</span>
          </div>
        ))}
    </section>
  );
}
