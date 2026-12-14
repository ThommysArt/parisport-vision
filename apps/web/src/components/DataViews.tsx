import { useState } from "react";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "./ui/table";
import { Button } from "./ui/button";
import { playerTable } from "@vision/model/playerTable";
import type { PlayerRow, Board, RallyGame } from "@vision/model/courtDetail";
export function PlayerTable({ players }: { players: PlayerRow[] }) {
  const [by, sort] = useState("");
  const { columns, sorted } = playerTable(players, by);
  if (!players.length) return null;
  return (
    <Table className="athletes">
      <TableHeader>
        <TableRow>
          {["Name", ...columns].map((c) => (
            <TableHead key={c}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => sort(c === by ? "" : c)}
              >
                {c}
                {by === c ? (c === "Name" ? " ↑" : " ↓") : ""}
              </Button>
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {sorted.map((p, j) => (
          <TableRow key={p.name + j}>
            <TableCell>
              {p.name}
              <small>{p.role}</small>
            </TableCell>
            {columns.map((c) => (
              <TableCell
                key={c}
                aria-label={p.name + " " + c + " " + (p.cells[c] ?? "—")}
              >
                {p.cells[c] ?? "—"}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
export function Tactics({
  boards,
  names,
}: {
  boards: Board[];
  names: string[];
}) {
  return (
    <>
      {boards.map((b) => (
        <div key={b.title} className="game-plan">
          <h3>{b.title}</h3>
          <p className="note">{b.caption}</p>
          <div className="court-compare">
            <strong>{names[0]}</strong>
            <span>vs</span>
            <strong>{names[1]}</strong>
          </div>
          {!!b.zones?.length && (
            <div className="zone-matrix">
              {b.zones.map((z) => (
                <div key={z.label}>
                  {z.values.map((n, i) => (
                    <div
                      key={i}
                      style={{
                        background:
                          "color-mix(in srgb, var(" +
                          (i ? "--blue" : "--mint") +
                          ") " +
                          Math.round(n * 58) +
                          "%, var(--panel-2))",
                      }}
                    >
                      {Math.round(n * 100)}%
                    </div>
                  ))}
                  <small>{z.label}</small>
                </div>
              ))}
            </div>
          )}
          {b.metrics.map((m, i) => (
            <div className="court-compare" key={i}>
              <strong>{m.values[0]}</strong>
              <span>{m.label}</span>
              <strong>{m.values[1]}</strong>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
export function PointLog({ games }: { games: RallyGame[] }) {
  const [open, show] = useState(0);
  return (
    <div>
      <p className="note">
        Select a game to see point winners, server, direction and finish. BP
        marks a break point.
      </p>
      {games.map((g, i) => (
        <div key={i}>
          <Button
            variant="ghost"
            className="point-row"
            aria-expanded={open === i}
            onClick={() => show(open === i ? -1 : i)}
          >
            <strong>{g.label}</strong>
            {g.heading}
            <span>{i === open ? "−" : "+"}</span>
          </Button>
          {open === i &&
            g.points.map((pt, j) => (
              <p key={j} className="note rally">
                {j + 1} · {pt}
              </p>
            ))}
        </div>
      ))}
    </div>
  );
}
