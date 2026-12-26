import { useCourtSlip } from "@vision/model/useCourtSlip";
import { slipReview } from "@vision/model/courtSlip";
import { when, type CourtSport } from "@vision/model/courts";
import { state, saveCourts } from "../store";
import { Button, Panel, Segmented } from "./ui";
import { pct } from "../util";
export function SportBuilder({ sport }: { sport: CourtSport }) {
  const b = useCourtSlip(state.courts, saveCourts, sport);
  const { all, assessment } = slipReview([], state.courts, state.now, sport);
  return (
    <Panel className="court-lab stack">
      {assessment && (
        <>
          <h3>
            {all.length} to land · {pct(assessment.chance)}
          </h3>
          <p className="note">
            Independent forecast · weakest pick {assessment.weakest.label} ·{" "}
            {assessment.verdict}
          </p>
        </>
      )}
      <h2>{sport} builder</h2>
      <Segmented
        labels={["Today", "Through tomorrow", "Next 7 days"]}
        value={b.days}
        onChange={b.range}
      />
      <div className="between">
        <Button
          aria-label="Fewer picks"
          disabled={b.count <= 1}
          onClick={() => b.change(Math.max(1, b.count - 1))}
        >
          −
        </Button>
        <strong>{b.count} picks</strong>
        <Button aria-label="More picks" onClick={() => b.change(b.count + 1)}>
          +
        </Button>
      </div>
      <Button variant="primary" disabled={b.pending} onClick={b.build}>
        {b.pending ? "Checking games…" : "Find picks"}
      </Button>
      <p className="note">
        Unpriced winners from historical simulations. Verify availability before
        using these projections.
      </p>
      {b.error && <p role="status">{b.error}</p>}
      {!!b.available.length && (
        <Button onClick={() => b.add(b.available.slice(0, b.count))}>
          Add top {Math.min(b.count, b.available.length)}
        </Button>
      )}
      {b.available.map((p) => (
        <div key={p.game.id} className="between">
          <div>
            <strong>
              {p.winner} · {pct(p.probability)}
            </strong>
            <p className="note">
              {p.game.sides.map((s) => s.name).join(" v ")} · {when(p.game)}
            </p>
          </div>
          <Button onClick={() => b.add([p])}>Add</Button>
        </div>
      ))}
    </Panel>
  );
}
