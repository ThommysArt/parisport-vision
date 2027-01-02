// Fixed pre-match questions. Settle the simulation against the matching
// singles record, including both players even if some stats are absent.
export function tennisEvents(a, names, row, bestOf, winner) {
  const events = [];
  const binary = (key, p, actual) => events.push({ key, p, actual });
  const stat = (key, label, line, actual) => {
    const values = a.lines.find((x) => x.label === label)?.values;
    events.push({
      key,
      line,
      actual,
      p: values && values.filter((x) => x > line).length / values.length,
      mean: values && values.reduce((x, y) => x + y, 0) / values.length,
    });
  };
  const sets = row?.sets;
  const stats = row?.stats;
  const market = (label) => a.markets.find((x) => x.label === label)?.p;
  binary("winner", a.wins[0], 1 - winner);
  binary(
    "deciding set",
    market("Deciding set"),
    sets && Number(sets.length === bestOf),
  );
  binary(
    "tie-break",
    market("Any tie-break"),
    sets && Number(sets.some(([x, y]) => x + y === 13)),
  );
  const games = [0, 1].map((i) => sets?.reduce((s, pair) => s + pair[i], 0));
  const points = stats?.map((x) => x.svpt);
  stat(
    "total games",
    "Total games",
    bestOf === 5 ? 38.5 : 22.5,
    sets && games[0] + games[1],
  );
  stat(
    "total points",
    "Total points",
    bestOf === 5 ? 240.5 : 140.5,
    points?.every(Number.isFinite) ? points[0] + points[1] : undefined,
  );
  for (const [i, name] of names.entries()) {
    const side = i === winner ? 0 : 1;
    const player = stats?.[side],
      rival = stats?.[1 - side];
    const breaks =
      Number.isFinite(rival?.bpFaced) &&
      Number.isFinite(rival.bpSaved) &&
      rival.bpFaced >= rival.bpSaved
        ? rival.bpFaced - rival.bpSaved
        : undefined;
    stat(
      "player games",
      name + " games",
      bestOf === 5 ? 18.5 : 11.5,
      games[side],
    );
    stat("player aces", name + " aces", 3.5, player?.ace);
    stat("player double faults", name + " double faults", 2.5, player?.df);
    stat("player breaks", name + " breaks", 2.5, breaks);
  }
  return events;
}

// Use the complete analytic score probabilities, including both ways a
// best-of-five can finish without a deciding set. Keep this diagnostic
// separate so a best-of-three decider is never counted a second time.
export function setCount(a, bestOf, sets) {
  const first = (bestOf + 1) / 2;
  const p = Array(first).fill(0);
  for (const market of a.markets) {
    const score = /^Sets (\d)–(\d)$/.exec(market.label);
    if (score) p[+score[1] + +score[2] - first] += market.p;
  }
  const total = p.reduce((x, y) => x + y, 0);
  if (total && Math.abs(1 - total) > 1e-6)
    throw Error("Incomplete tennis score distribution");
  return {
    key: "sets",
    p: total ? p : undefined,
    actual: sets ? sets.length - first : undefined,
    mean: total ? p.reduce((x, v, i) => x + i * v, 0) : undefined,
  };
}
