import type { Athlete } from "./review.ts";
import type { PlayerRow } from "./courtDetail.ts";
export function footballRows(players: Athlete[]): PlayerRow[] {
  return players.map((p) => ({
    name: p.name,
    role: p.position,
    cells: {
      GP: String(p.games),
      XI: String(p.starts),
      MIN: String(p.minutes),
      G: String(p.goals),
      A: String(p.assists),
      SH: String(p.shots),
      "G/90": p.minutes ? ((p.goals * 90) / p.minutes).toFixed(2) : "—",
      "SH/90": p.minutes ? ((p.shots * 90) / p.minutes).toFixed(2) : "—",
    },
  }));
}
export function playerTable(players: PlayerRow[], by: string) {
  const columns = [...new Set(players.flatMap((p) => Object.keys(p.cells)))];
  const sorted = by
    ? [...players].sort((a, b) => {
        const read = (p: PlayerRow) => Number.parseFloat(p.cells[by]);
        const x = read(a),
          y = read(b);
        return by === "Name"
          ? a.name.localeCompare(b.name)
          : (Number.isFinite(y) ? y : -Infinity) -
              (Number.isFinite(x) ? x : -Infinity) ||
              a.name.localeCompare(b.name);
      })
    : players;
  return { columns, sorted };
}
