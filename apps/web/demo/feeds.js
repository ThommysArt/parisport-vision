import pack from "./pack.js";

export function useBrowserFeeds() {}
export async function clearFeeds() {}
export async function feedJson() {
  throw Error("Live updates are unavailable in the fictional demo");
}

export async function boardJson(url) {
  const nba = url.includes("/basketball/");
  const tour = nba ? "NBA" : url.includes("/atp/") ? "ATP" : "WTA";
  const roster = pack["court-data"][tour];
  const names = nba ? Object.values(roster.teams) : Object.keys(roster);
  const competitions = [false, true].map((done) => ({
    id: tour + (done ? "past" : "next"),
    date: new Date(Date.now() + (done ? -1 : 1) * 86400000).toISOString(),
    status: {
      type: {
        name: done ? "STATUS_FINAL" : "STATUS_SCHEDULED",
        state: done ? "post" : "pre",
        completed: done,
      },
    },
    competitors: names.map((displayName, i) => ({
      id: String(i + 1),
      [nba ? "team" : "athlete"]: { displayName },
      homeAway: i ? "away" : "home",
      ...(done
        ? {
            winner: !i,
            score: String(112 - i * 4),
            linescores: (nba
              ? [28 - i, 28 - i, 28 - i, 28 - i]
              : [6 - i * 2, 6 - i * 3]
            ).map((value) => ({ value })),
          }
        : {}),
    })),
  }));
  const event = nba
    ? { competitions }
    : {
        name: "Bay Open",
        groupings: [
          {
            grouping: {
              slug: tour === "ATP" ? "mens-singles" : "womens-singles",
            },
            competitions,
          },
        ],
      };
  return { data: { events: [event] }, stale: false };
}
