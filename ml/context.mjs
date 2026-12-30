import { readFileSync, existsSync } from "node:fs";
import clubs from "../packages/model/club-ids.json" with { type: "json" };
import leagues from "../packages/model/competitions.json" with { type: "json" };
import {
  availability,
  addProfile,
  scoreboard,
  squadNews,
  commentary,
} from "../packages/model/feeds.ts";
import ids from "../packages/model/team-ids.json" with { type: "json" };
const read = (path) => JSON.parse(readFileSync("data/raw/" + path, "utf8"));
const { days, today } = JSON.parse(readFileSync(0, "utf8"));
const games = days.flatMap((day) => scoreboard(read(day), ids));
import { projection } from "../packages/model/projection.ts";
const profiles = {},
  early = {};
const split = new Date(Date.parse(today) - 7 * 86400000).toISOString();
let goals = 0,
  validated = 0,
  loss = 0,
  baseline = 0,
  mass = 0;
let samples = 0;
for (const g of games) {
  const path = "events/" + g.id + ".json";
  if (!g.score || !existsSync("data/raw/" + path)) continue;
  const { plays } = commentary(read(path));
  if (!plays.length) continue;
  addProfile(profiles, g, plays);
  samples++;
  if (g.at < split) {
    addProfile(early, g, plays);
  } else {
    const pred = projection(g, { profiles: early, profileDate: split }, [1, 1]);
    for (const play of plays) {
      const bin = Math.floor((play.minute - 1) / 5);
      loss -= play.weight * Math.log(pred[play.side][bin]);
      baseline -= play.weight * Math.log((bin < 9 ? 0.45 : 0.55) / 9);
      mass += play.weight;
    }
  }
  if (
    g.score.every(
      (score, i) =>
        plays.filter((p) => p.goal && p.side === i).length === score,
    )
  ) {
    validated++;
    goals += g.score[0] + g.score[1];
  }
}
const squads = squadNews(read("fpl.json"));
const incompleteSquads = new Set();
for (const code in leagues)
  for (const page of ["sperrenausfaelle", "verletztespieler"]) {
    const file = "data/raw/news/" + code + "-" + page + ".html";
    let reports;
    try {
      reports = availability(readFileSync(file, "utf8"), clubs, today);
    } catch (e) {
      if (
        process.env.ALLOW_PARTIAL_SQUADS !== "1" ||
        (e.code !== "ENOENT" && e.message !== "Unavailable squad report")
      )
        throw e;
      console.error("Missing squad coverage:", file);
      incompleteSquads.add(code);
      continue;
    }
    for (const [team, rows] of Object.entries(reports))
      (squads[team] ??= []).push(...rows);
  }
process.stdout.write(
  JSON.stringify({
    games,
    squads,
    incompleteSquads: [...incompleteSquads],
    profiles,
    newsDate: today,
    profileDate: today,
    samples,
    validation: {
      validated,
      goals,
      loss: mass ? loss / mass : null,
      baseline: mass ? baseline / mass : null,
    },
  }),
);
