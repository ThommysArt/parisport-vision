const fs = require("fs"),
  { JSDOM } = require("jsdom");
const assert = require("node:assert/strict");
const snapshot = require("../packages/model/snapshot.json");
const root = "apps/native/dist";
const dom = new JSDOM(fs.readFileSync(root + "/index.html", "utf8"), {
  url: "https://test.local/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const w = dom.window,
  d = w.document;
w.__PARISPORT_TEST__ = true;
const weekly = process.env.WEEKLY === "1";
const day = 86400000;
// The normal flow runs inside the one-hour schedule cache window.
const clock =
  Date.parse(snapshot.asOf) + (weekly ? 7 * day + 8 * 3600000 : 30 * 60000);
const started = Date.now();
w.Date.now = () => clock + (Date.now() - started);
const online = process.env.REPLAY_FEEDS === "1";
const requested = [];
async function fetchFeed(url) {
  if (/sports\/(basketball|tennis)\//.test(url))
    return require("./courts.cjs")(url, clock);
  requested.push(url);
  if (!online) throw Error("offline test");
  const source = new URL(url);
  let file;
  if (
    source.hostname === "site.api.espn.com" &&
    source.pathname.endsWith("/scoreboard")
  ) {
    file = "days/" + source.searchParams.get("dates") + ".json";
  }
  if (
    source.hostname === "site.api.espn.com" &&
    source.pathname.endsWith("/news")
  )
    file = "press/" + source.pathname.split("/").at(-2) + ".json";
  if (source.hostname === "fantasy.premierleague.com") file = "fpl.json";
  if (source.hostname === "www.football-data.co.uk")
    file = source.pathname.split("/").slice(-2).join("/");
  if (source.hostname === "www.transfermarkt.com") {
    const parts = source.pathname.split("/");
    const code = Object.entries(
      require("../packages/model/competitions.json"),
    ).find(([k, [slug]]) => slug === parts[1])[0];
    file = "news/" + code + "-" + parts[2] + ".html";
  }
  if (!file) throw Error("Unexpected request " + url);
  return new Response(fs.readFileSync("data/raw/" + file));
}
Object.assign(w, {
  TextDecoder,
  TextEncoder,
  Request,
  Response,
  Headers,
  fetch: fetchFeed,
  structuredClone,
  matchMedia: () => ({
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    matches: false,
  }),
  ResizeObserver: class {
    observe() {}
    disconnect() {}
    unobserve() {}
  },
  CSSFontFaceRule: w.CSSFontFaceRule || class {},
  scrollTo() {},
  innerWidth: 390,
  innerHeight: 840,
});
d.fonts = { load: async () => [{}], check: () => true, addEventListener() {} };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const report = () => console.log(w.location.pathname);
(async () => {
  const scripts = [...d.querySelectorAll("script[src]")];
  for (const tag of scripts)
    w.eval(fs.readFileSync(root + tag.getAttribute("src"), "utf8"));
  // jsdom's outside-only mode skips Metro's lazy route scripts. Register the
  // exported chunks before navigating so the same flow tests split builds.
  if (scripts.some((tag) => tag.src.includes("/__expo-metro-runtime-"))) {
    const initial = new Set(scripts.map((tag) => tag.src.split("/").pop()));
    const chunks = root + "/_expo/static/js/web";
    for (const name of fs.readdirSync(chunks)) {
      if (name.endsWith(".js") && !initial.has(name))
        w.eval(fs.readFileSync(chunks + "/" + name, "utf8"));
    }
  }
  // Rendering can span several event-loop turns during concurrent native builds.
  for (let i = 0; i < 160 && !d.querySelector('[aria-label="Warnings"]'); i++)
    await wait(125);
  assert.ok(
    d.querySelector('[aria-label="Warnings"]'),
    d.body.textContent.slice(0, 300),
  );
  report();
  if (weekly) {
    for (
      let i = 0;
      i < 120 &&
      !JSON.parse(w.localStorage.getItem("model-v2"))?.runs.some(
        (r) => r.mode === (weekly ? "Weekly" : "Manual"),
      );
      i++
    )
      await wait(250);
    const saved = JSON.parse(w.localStorage.getItem("model-v2"));
    assert.equal(saved.runs[0].mode, "Weekly");
    assert.equal(saved.runs.length, 2);
    assert.ok(saved.runs[0].n > 0 && !saved.runs[0].failed, saved.runs[0].note);
    assert.match(saved.runs[0].note, /cached results/);
    assert.equal(saved.last, Date.parse(snapshot.asOf));
    const days = requested
      .filter((u) => u.includes("scoreboard?"))
      .map((u) => new URL(u).searchParams.get("dates"));
    const target = (i) =>
      new Date(clock + i * day).toISOString().slice(0, 10).replaceAll("-", "");
    assert.ok(days.includes(target(20)));
    assert.ok(days.every((d) => d >= target(-14) && d <= target(20)));
    assert.equal(days.length, new Set(days).size);
    console.log(
      "Weekly run checked",
      saved.runs[0],
      days.length,
      "unique fixture days",
    );
    w.close();
    return;
  }
  const tap = async (text) => {
    let t =
      [...d.querySelectorAll("[aria-label]")].find(
        (x) => x.getAttribute("aria-label") === text,
      ) || [...d.querySelectorAll("*")].find((x) => x.textContent === text);
    if (!t) throw Error("Missing " + text);
    t.dispatchEvent(
      new w.MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }),
    );
    await wait(650);
    report();
  };
  await tap("Basketball");
  await tap(
    new Date(clock + day).toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }),
  );
  assert.match(d.body.textContent, /No fixtures for this selection/);
  await tap("All dates");
  await tap("Save Team One vs Team Two");
  await tap("Saved");
  await tap("Open Team One vs Team Two");
  assert.match(d.body.textContent, /Median score/);
  assert.match(d.body.textContent, /Live score and clock/);
  await tap("Choose player · Team One");
  await tap("Rookie Guard");
  assert.match(d.body.textContent, /Rookie Guard pts/);
  await tap("Stats");
  assert.match(d.body.textContent, /Assisted baskets/);
  await tap("Simulate");
  await tap("Fast pace");
  assert.match(d.body.textContent, /Scenario · Fast pace/);
  await tap("Markets");
  assert.match(d.body.textContent, /Scenario · Fast pace/);
  await tap("Reset simulation");
  assert.doesNotMatch(d.body.textContent, /Scenario · Fast pace/);
  await tap("Simulate");
  await tap("Baseline");
  await tap("Tactics");
  assert.match(d.body.textContent, /Shot profile/);
  await tap("Markets");
  assert.match(d.body.textContent, /First half/);
  await tap("Raise Total points");
  await tap("Overview");
  await tap("Pin winner · Team One");
  await tap("Go back");
  await tap("Results");
  assert.match(d.body.textContent, /90–88/);
  await tap("Open Team One vs Team Two");
  assert.match(d.body.textContent, /longest unanswered run/);
  await tap("Players");
  assert.match(d.body.textContent, /First Guard/);
  assert.match(d.body.textContent, /22/);
  await tap("Timeline");
  assert.match(d.body.textContent, /Technical foul/);
  await tap("Go back");
  await tap("Tennis");
  await tap("Open Player One vs Player Two");
  assert.match(d.body.textContent, /Winner only · estimated from both tour ranks/);
  await tap("Pin winner · Player Two");
  await tap("Go back");
  await tap("Results");
  await tap("Open Player One vs Player Two");
  assert.match(d.body.textContent, /Games won in each set/);
  await tap("Go back");
  await tap("Archive");
  await tap("With point log");
  const archived = [...d.querySelectorAll("[aria-label]")].find((el) =>
    el
      .getAttribute("aria-label")
      ?.startsWith("Open Lorenzo Musetti vs Rafael Jodar"),
  );
  assert.ok(archived);
  await tap(archived.getAttribute("aria-label"));
  await tap("Points");
  assert.match(d.body.textContent, /S1 · /);
  await tap("Go back");
  await tap("Results");
  await tap("Bet slip");
  await tap("Slip · NBA");
  assert.match(d.body.textContent, /Basketball builder/);
  await tap("Slip · Tennis");
  assert.match(d.body.textContent, /Tennis builder/);
  await tap("Slip · Mixed");
  assert.match(d.body.textContent, /All 2 to land/);
  await tap("Remove Player Two");
  await tap("Remove Team One");
  await tap("Slip · Football");
  await tap("Matches");
  await tap("Football");
  const first = snapshot.fixtures.find(
    (g) => Date.parse(g.at) >= Date.parse(snapshot.asOf),
  );
  assert.ok(first);
  await tap("Results");
  const final = JSON.parse(snapshot.context)
    .games.filter(
      (g) =>
        g.score &&
        snapshot.leagues[g.league]?.teams[g.home] &&
        snapshot.leagues[g.league]?.teams[g.away],
    )
    .sort((a, b) => a.at.localeCompare(b.at))
    .at(-1);
  await tap("Open " + final.home + " vs " + final.away);
  assert.match(d.body.textContent, /Match report/);
  assert.doesNotMatch(d.body.textContent, /Specialist review/);
  await tap("Review");
  assert.match(d.body.textContent, /Past kickoff/);
  await tap("Report");
  assert.doesNotMatch(d.body.textContent, /Specialist review/);
  await tap("Go back");
  await tap("Warnings");
  assert.match(d.body.textContent, /Match centre/);
  await tap("Leagues");
  assert.match(d.body.textContent, /Next 21 days/);
  await tap("Games");
  const input = async (placeholder, value) => {
    const el = d.querySelector('input[placeholder="' + placeholder + '"]');
    assert.ok(el, placeholder);
    Object.getOwnPropertyDescriptor(
      w.HTMLInputElement.prototype,
      "value",
    ).set.call(el, value);
    el.dispatchEvent(new w.Event("input", { bubbles: true }));
    await wait(600);
  };
  const later = snapshot.fixtures.find(
    (g) => Date.parse(g.at) >= Date.parse(snapshot.asOf) + 7 * day,
  );
  if (later) {
    await input("Search teams or leagues", later.home);
    assert.match(d.body.textContent, /Search results/);
    assert.ok(d.body.textContent.includes(later.away));
    await tap("Clear search");
  }
  await tap("Next day");
  await tap("Previous day");
  for (
    let i = 0;
    i < Math.floor((Date.parse(first.at) - Date.parse(snapshot.asOf)) / day);
    i++
  )
    await tap("Next day");
  await tap("Save " + first.home + " vs " + first.away);
  await tap("Open " + first.home + " vs " + first.away);
  assert.match(d.body.textContent, /Game momentum/);
  assert.match(d.body.textContent, /Specialist review/);
  assert.match(d.body.textContent, /Boosted trees/);
  assert.match(d.body.textContent, /Scoring windows/);
  await tap("Teams");
  assert.match(d.body.textContent, /Recent form/);
  await tap("Simulate");
  const control = (label) =>
    [...d.querySelectorAll("[aria-label]")].find(
      (el) => el.getAttribute("aria-label") === label,
    );
  assert.equal(
    control("Add goal " + first.home).getAttribute("aria-disabled"),
    "true",
  );
  await tap("HT");
  assert.match(d.body.textContent, /Halftime scenarios/);
  assert.match(d.body.textContent, /Selected · 0–0/);
  await tap("Next minute");
  assert.match(d.body.textContent, /Minute 46/);
  await tap("Heavy");
  await tap("Add goal " + first.home);
  assert.match(d.body.textContent, /Similar situations/);
  await tap(first.away + " scoring rate · −25%");
  assert.equal(
    control(first.away + " scoring rate · −25%").getAttribute("aria-pressed"),
    "true",
  );
  assert.equal(
    control(first.home + " scoring rate · Base").getAttribute("aria-pressed"),
    "true",
  );
  await tap("Reset scenario");
  assert.match(d.body.textContent, /Minute 0/);
  assert.equal(
    control("Remove goal " + first.home).getAttribute("aria-disabled"),
    "true",
  );
  assert.equal(
    control(first.away + " scoring rate · Base").getAttribute("aria-pressed"),
    "true",
  );
  await tap("Markets");
  assert.match(d.body.textContent, /Most likely scores/);
  await tap("Add to slip Draw");
  await tap("Add to slip Both to score · Yes");
  assert.equal(
    JSON.parse(w.localStorage.getItem("prefs-v2")).pinned[first.id],
    "Both to score · Yes",
  );

  await tap("Review");
  await tap("Edit squad");
  assert.match(d.body.textContent, /International duty/);
  await input("Player name", "Example Player");
  await tap("International duty");
  await tap("Apply to forecast");
  assert.equal(
    JSON.parse(w.localStorage.getItem("prefs-v2")).changes[first.id][0].reason,
    "International duty",
  );
  await tap("Go back");
  await tap("Bet slip");
  assert.match(d.body.textContent, /Manual picks/);
  assert.match(
    d.body.textContent,
    Date.parse(first.at) > w.Date.now()
      ? /Est\. combined odds/
      : /Combined odds unavailable/,
  );
  await tap("Remove pinned Both to score · Yes");
  assert.deepEqual(JSON.parse(w.localStorage.getItem("prefs-v2")).pinned, {});
  await tap("History");
  assert.match(d.body.textContent, /Before kickoff/);
  await tap("Nations");
  assert.match(d.body.textContent, /National teams use ratings/);
  await tap("Intl. clubs");
  assert.match(
    d.body.textContent,
    /Club forecasts combine boosted trees with scoring rates and opponent strength/,
  );
  await tap("Domestic");
  await tap("Retrain now");
  for (
    let i = 0;
    i < 80 &&
    !JSON.parse(w.localStorage.getItem("model-v2"))?.runs.some(
      (r) => r.mode === (weekly ? "Weekly" : "Manual"),
    );
    i++
  )
    await wait(250);
  const saved = JSON.parse(w.localStorage.getItem("model-v2"));
  assert.equal(saved.runs[0].mode, "Manual");
  assert.ok(saved.audit.every((x) => x.recorded < Date.parse(x.kickoff)));
  assert.ok(saved.runs[0].n > 0 && !saved.runs[0].failed, saved.runs[0].note);
  assert.equal(
    JSON.parse(w.localStorage.getItem("prefs-v2")).favorites[0],
    first.id,
  );
  if (online)
    assert.match(saved.runs[0].note, /Results refreshed · 28-day holdout/);
  else assert.match(saved.runs[0].note, /cached results/);
  assert.ok(
    !requested.some((u) => u.includes("scoreboard?")),
    "Cached fixtures should not be downloaded again",
  );
  console.log(saved.runs[0]);
  await tap("Release backtest");
  assert.match(d.body.textContent, /Attack timing/);
  await tap("Bet slip");
  if (online) {
    await tap("Refresh prices");
    const requests = () => requested.filter((u) => u.includes("scoreboard?"));
    const days = requests().length;
    assert.ok(days > 0 && days <= 21);
    await tap("Refresh prices");
    assert.equal(requests().length, days);
  }
  assert.match(d.body.textContent, /Today/);
  await tap("Date range");
  await tap("Next 21 days");
  await input("1.50", "2.20");
  await tap("Build slip");
  assert.match(d.body.textContent, /Minimum cannot exceed maximum/);
  await input("1.50", "1,50");
  await tap("More matches");
  await tap("Build slip");
  await tap("Use full draft");
  assert.match(d.body.textContent, /4 of 4 selected/);
  assert.equal(d.querySelectorAll('[aria-label^="Remove pick "]').length, 4);
  const ranked = Number(d.body.textContent.match(/Top (\d+)/)?.[1]);
  assert.ok(ranked > 10);
  assert.match(d.body.textContent, /Weakest/);
  await tap("Remove pick 1");
  await tap("Add pick 6");
  await tap("My slip (4)");
  const fixtures = () =>
    [...d.querySelectorAll('[aria-label^="Forecast for "]')].map((el) =>
      el.getAttribute("aria-label"),
    );
  const selected = fixtures();
  assert.equal(selected.length, 4);
  await tap(selected[0]);
  assert.match(d.body.textContent, /Game momentum/);
  await tap("Go back");
  assert.deepEqual(fixtures(), selected);
  await tap("Matches");
  await tap("Saved");
  assert.match(d.body.textContent, /Following/);
  await tap("Bet slip");
  assert.deepEqual(fixtures(), selected);
  assert.ok(d.querySelector('[aria-label="Remove pick 6"]'));
  const replaced = selected[0]
    .replace(/^Forecast for /, "")
    .replace(" vs ", " v ");
  await tap("Top " + ranked);
  await tap("Add pick 1");
  assert.match(d.body.textContent, /Which pick should this replace/);
  await tap(replaced);
  assert.doesNotMatch(d.body.textContent, /Which pick should this replace/);
  await tap("My slip (4)");
  assert.ok(d.querySelector('[aria-label="Remove pick 1"]'));
  assert.ok(!fixtures().includes(selected[0]));
  assert.deepEqual(fixtures().slice(1), selected.slice(1));
  assert.equal(fixtures().length, 4);
  const finalSelection = fixtures();
  await tap("Edit filters");
  assert.deepEqual(fixtures(), finalSelection);
  await tap("Fewer matches");
  await input("1.50", "99");
  await input("2.00", "100");
  await tap("Build slip");
  assert.match(d.body.textContent, /Found \d+ of 3 automatic picks/);
  await tap("Matchup");
  await tap("Matchup · Tennis");
  await tap("WTA");
  await tap("Swap sides");
  await tap("Run model");
  assert.match(d.body.textContent, /Hypothetical/);
  await tap("Tactics");
  assert.match(d.body.textContent, /Serve & return plan/);
  await tap("Go back");
  await tap("Matchup · Football");
  await input("Find a team", "no matching team exists");
  assert.match(d.body.textContent, /No matching teams/);
  await tap("Clear team search");
  assert.doesNotMatch(d.body.textContent, /No matching teams/);
  await tap("Run forecast");
  assert.match(d.body.textContent, /Hypothetical/);
  await tap("Go back");
  await tap("Settings");
  await tap("Light");
  await tap("Material 3 Expressive");
  assert.equal(JSON.parse(w.localStorage.getItem("prefs-v2")).material, true);
  await tap("Dark");
  assert.match(d.body.textContent, /Offline database/);
  await tap("Clear squad edits");
  await tap("Cancel");
  assert.ok(JSON.parse(w.localStorage.getItem("prefs-v2")).changes[first.id]);
  await tap("Clear squad edits");
  await tap("Confirm");
  assert.deepEqual(JSON.parse(w.localStorage.getItem("prefs-v2")).changes, {});
  assert.equal(
    JSON.parse(w.localStorage.getItem("prefs-v2")).favorites[0],
    first.id,
  );
  await tap("Clear history");
  await tap("Confirm");
  assert.equal(JSON.parse(w.localStorage.getItem("model-v2")).audit.length, 0);
  await tap("Restore bundled data");
  await tap("Confirm");
  assert.equal(
    JSON.parse(w.localStorage.getItem("model-v2")).last,
    Date.parse(snapshot.asOf),
  );
  w.localStorage.setItem("other-app", "untouched");
  await tap("Reset app");
  await tap("Confirm");
  assert.equal(w.localStorage.getItem("model-v2"), null);
  assert.equal(w.localStorage.getItem("prefs-v2"), null);
  assert.equal(w.localStorage.getItem("other-app"), "untouched");
  w.close();
})().catch((err) => {
  console.error(err.stack?.slice(0, 1400));
  process.exit(1);
});
