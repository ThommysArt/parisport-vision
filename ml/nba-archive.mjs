// Match only the opening prices of the two expected teams.
export function archivedOpening(nbaOpening, lines, home, away) {
  const books = (lines ?? []).map(([id, h, a]) => ({
    provider: { id },
    homeTeamOdds: { team: { id: h[0] } },
    awayTeamOdds: { team: { id: a[0] } },
    moneyline: {
      home: { open: { odds: h[1] } },
      away: { open: { odds: a[1] } },
    },
    pointSpread: {
      home: { open: { line: h[2] } },
      away: { open: { line: a[2] } },
    },
  }));
  return nbaOpening(books, home, away);
}
