import { ChevronDown, Star, X } from "lucide-react";
import {
  type CourtSport,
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
        <Badge>{b.games.length} matches</Badge>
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
      {b.games.map((g) => {
        const open = b.open === g.id;
        const detail = open ? b.details(g) : null;
        const names = g.sides.map((p) => p.name).join(" vs ");
        return (
          <Panel key={g.id}>
            <div className="between">
              <span className="note">
                {g.title} · {when(g)}
              </span>
              <Action
                variant="ghost"
                size="icon"
                aria-label={(b.saved(g) ? "Unsave " : "Save ") + names}
                aria-pressed={b.saved(g)}
                onClick={() => b.toggle(g)}
              >
                <Star fill={b.saved(g) ? "currentColor" : "none"} />
              </Action>
            </div>
            <Action
              variant="ghost"
              className="court-match"
              aria-expanded={open}
              aria-label={(open ? "Close " : "Open ") + names}
              onClick={() => b.expand(open ? "" : g.id)}
            >
              <span>
                {g.sides[0].name}
                <br />
                {g.sides[1].name}
              </span>
              <strong>{score(g, b.now)}</strong>
              <ChevronDown className={open ? "rotate-180" : ""} />
            </Action>
            {detail && (
              <div className="court-detail stack">
                <p className="note">
                  {detail.snapshot ? "Saved snapshot · " : ""}
                  {g.venue || g.title}
                </p>
                {g.sides.map((p, i) => (
                  <div key={p.id}>
                    <div className="between">
                      <h3>{p.name}</h3>
                      {!detail.snapshot && detail.percent && (
                        <Badge>{detail.percent[i]}% win</Badge>
                      )}
                    </div>
                    <p className="note">{detail.stats[i].notes}</p>
                    {detail.canPick && (
                      <Button
                        variant={
                          detail.winner === p.name ? "primary" : undefined
                        }
                        onClick={() => detail.pick(p.name)}
                      >
                        {detail.winner === p.name
                          ? "Remove from slip"
                          : "Pin winner · " + p.name}
                      </Button>
                    )}
                  </div>
                ))}
                {!detail.snapshot && <p>{detail.explanation}</p>}
                {detail.canPick && (
                  <p className="note">
                    Manual picks only · No prices or combined odds.
                  </p>
                )}
              </div>
            )}
          </Panel>
        );
      })}
    </section>
  );
}

export function CourtPicks() {
  const picks = Object.values(state.courts.picks);
  if (!picks.length) return null;
  return (
    <section className="court-board">
      <Panel>
        <h2>Manual winners</h2>
        <p className="note">
          Saved at selection · No prices. Excluded from football totals.
        </p>
        {picks.map(({ game, winner }) => (
          <div key={game.id} className="between">
            <div>
              <strong>
                {game.tour} · {winner} to win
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
