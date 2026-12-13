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
      id: String(i + 1),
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
