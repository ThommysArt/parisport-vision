// Deterministic ESPN-shaped responses for both exported clients.
module.exports = function courtFeed(url, clock) {
  const reserve = { id: "42", displayName: "Rookie Guard" };
  if (url.endsWith("/roster"))
    return Response.json({
      athletes: url.includes("/mock-0/") ? [reserve] : [],
    });
  if (url.endsWith("/injuries")) return Response.json({ injuries: [] });
  if (url.endsWith("/gamelog"))
    return Response.json({
      names: [
        "minutes",
        "points",
        "assists",
        "totalRebounds",
        "threePointFieldGoalsMade-threePointFieldGoalsAttempted",
      ],
      events: { past: { gameDate: new Date(clock - 86400000).toISOString() } },
      seasonTypes: [
        {
          categories: [
            {
              events: [
                { eventId: "past", stats: ["31", "17", "5", "3", "2-5"] },
              ],
            },
          ],
        },
      ],
    });
  if (url.includes("/summary?event="))
    return Response.json({
      header: {
        id: new URL(url).searchParams.get("event"),
        competitions: [{ status: { type: { completed: true } } }],
      },
      boxscore: {
        players: [
          {
            team: { id: "mock-0" },
            statistics: [
              {
                names: ["MIN", "PTS", "3PT", "REB", "AST"],
                athletes: [
                  {
                    athlete: { id: "77", displayName: "First Guard" },
                    starter: true,
                    stats: ["34", "22", "2-7", "5", "9"],
                  },
                ],
              },
            ],
          },
        ],
      },
      plays: [
        {
          id: "1",
          period: { number: 1 },
          clock: { displayValue: "11:20" },
          scoringPlay: true,
          homeScore: 3,
          awayScore: 0,
        },
        {
          id: "2",
          period: { number: 1 },
          clock: { displayValue: "10:42" },
          text: "Technical foul",
        },
      ],
    });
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
    const live = competitions[0];
    live.date = new Date(clock - 5 * 60000).toISOString();
    live.status = {
      type: { name: "STATUS_IN_PROGRESS", state: "in", shortDetail: "Q1" },
      period: 1,
      clock: 480,
    };
    live.competitors.forEach((side, i) => {
      side.score = i ? "9" : "12";
    });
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
