// Display the available XI by role. Do not invent a position for unknown starters.
export function formationRows<T extends { position: string }>(players: T[]) {
  const groups: T[][] = [[], [], [], [], []];
  for (const player of players) {
    const p = player.position.toUpperCase();
    const row = /^(G|GK)$/.test(p)
      ? 4
      : /^(CD|CB|D$|LB|RB|LWB|RWB)/.test(p)
        ? 3
        : /^(DM|CM|M|RM|LM)/.test(p)
          ? 2
          : /^(AM|LW|RW)/.test(p)
            ? 1
            : /^(F|ST|CF|SS)/.test(p)
              ? 0
              : -1;
    if (row === -1) return [];
    groups[row].push(player);
  }
  if (players.length !== 11 || groups[4].length !== 1) return [];
  return groups.flatMap((group) => {
    const flank = (p: T) =>
      p.position.startsWith("L")
        ? -2
        : p.position.startsWith("R")
          ? 2
          : p.position.endsWith("L")
            ? -1
            : p.position.endsWith("R")
              ? 1
              : 0;
    group.sort((a, b) => flank(a) - flank(b));
    return group.length > 5
      ? [
          group.slice(0, Math.ceil(group.length / 2)),
          group.slice(Math.ceil(group.length / 2)),
        ]
      : group.length
        ? [group]
        : [];
  });
}
