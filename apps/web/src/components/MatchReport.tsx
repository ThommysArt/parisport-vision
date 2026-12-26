import { PlayerTable, Tactics, PointLog } from "./DataViews";
import type { Game } from "@vision/model/courts";
import type { EventGame } from "@vision/model/feeds";
import { useMatchReport } from "@vision/model/useMatchReport";
import { Button, Segmented } from "./ui";

export function MatchReport({ game }: { game: Game | EventGame }) {
  const {
    r,
    notes,
    sections,
    section,
    change,
    maximum,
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
      {sections.length > 1 && (
        <Segmented labels={sections} value={section} onChange={change} />
      )}
      {section === 0 && !!r.flow.length && (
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
      {notes.map((t, i) => (
        <p key={i} className="note">
          {t}
        </p>
      ))}
      {loading && <p role="status">Loading match data…</p>}
      {failed && (
        <div className="between">
          <p className="note">Showing available data.</p>
          <Button onClick={retry}>Retry</Button>
        </div>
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
      {sections[section] === "Tactics" && (
        <Tactics boards={r.boards} names={r.names} />
      )}
      {sections[section] === "Points" && <PointLog games={r.rallies} />}
      {sections[section] === "Players" &&
        r.players.map((team, i) =>
          team.length ? (
            <div key={i}>
              <h3>{r.names[i]}</h3>
              <PlayerTable players={team} />
            </div>
          ) : null,
        )}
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
