// Deterministic ESPN-shaped responses for both exported clients.
module.exports = function courtFeed(url, clock) {
  const tennis = url.includes("/tennis/");
  const tour = url.includes("/atp/") ? "atp" : "wta";
  if (url.endsWith("/rankings"))
    return Response.json({
      rankings: [
        {
          type: tour,
          ranks: [1, 2].map((current) => ({
            current,
            athlete: { id: String(current) },
          })),
        },
      ],
    });
  if (tennis && tour === "atp") return Response.json({ events: [] });
  const competitions = [false, true].map((done) => ({
    id: done ? "11" : "12",
    date: new Date(clock + (done ? -1 : 1) * 86400000).toISOString(),
    status: {
      type: done
        ? {
            name: "STATUS_FINAL",
            state: "post",
            completed: true,
            shortDetail: "Final",
          }
        : { name: "STATUS_SCHEDULED", state: "pre" },
    },
    competitors: ["One", "Two"].map((name, i) => ({
      id: tennis ? String(i + 1) : "mock-" + i,
      [tennis ? "athlete" : "team"]: {
        displayName: (tennis ? "Player " : "Team ") + name,
      },
      records: [{ type: "total", summary: i ? "2-6" : "6-2" }],
      ...(done
        ? {
            score: i ? "88" : "90",
            winner: !i,
            linescores: [{ value: i ? 3 : 6 }, { value: i ? 2 : 6 }],
          }
        : {}),
    })),
  }));
  if (!tennis) {
    for (let n = 1; n <= 6; n++) {
      const game = structuredClone(competitions[1]);
      game.id = "final-" + n;
      game.date = new Date(clock - n * 86400000).toISOString();
      game.competitors.forEach((side, i) => {
        side.score = String(112 - 4 * i + n);
        side.linescores = [26, 30, 27, 29 - 4 * i + n].map((value) => ({
          value,
        }));
        side.statistics = Object.entries({
          assists: 25,
          rebounds: 40,
          threePointFieldGoalsMade: 13,
          threePointFieldGoalsAttempted: 35,
          fieldGoalsMade: 40,
          fieldGoalsAttempted: 90,
          freeThrowsAttempted: 24,
        }).map(([name, value]) => ({ name, displayValue: String(value) }));
      });
      competitions.push(game);
    }
  }
  return Response.json({
    events: [
      tennis
        ? {
            name: "Test Open",
            groupings: [{ grouping: { slug: "womens-singles" }, competitions }],
          }
        : { competitions },
    ],
  });
};
