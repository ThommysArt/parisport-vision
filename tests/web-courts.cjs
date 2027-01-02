const assert = require("node:assert/strict");
const fs = require("node:fs");
const { JSDOM } = require("jsdom");
const feed = require("./courts.cjs");
const root = "apps/web/dist";
const dom = new JSDOM(fs.readFileSync(root + "/index.html", "utf8"), {
  url: "https://test.local/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const w = dom.window,
  d = w.document;
w.__PARISPORT_TEST__ = true;
w.Date.now = () =>
  Date.parse(require("../packages/model/snapshot.json").asOf + "T08:00:00Z");
Object.assign(w, {
  fetch: async (url) => feed(url, w.Date.now()),
  matchMedia: () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }),
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
  scrollTo() {},
  structuredClone,
  TextEncoder,
  TextDecoder,
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function expectText(pattern) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (pattern.test(d.body.textContent)) return;
    await wait(50);
  }
  assert.match(d.body.textContent, pattern);
}
async function tap(label) {
  for (let i = 0; i < 200; i++) {
    const el = [...d.querySelectorAll("button")].find(
      (b) => (b.getAttribute("aria-label") || b.textContent.trim()) === label,
    );
    if (el) {
      el.dispatchEvent(
        new w.MouseEvent("mousedown", { bubbles: true, button: 0 }),
      );
      el.click();
      await wait(60);
      return;
    }
    await wait(50);
  }
  throw Error("Missing " + label + " · " + d.body.textContent.slice(0, 320));
}
(async () => {
  // A settled journal entry enables the retrospective coverage table.
  const kickoff = w.Date.now() - 86400000;
  const forecast = [0.6, 0.25, 0.15];
  w.localStorage.setItem(
    "pv-journal",
    JSON.stringify([
      {
        id: "settled-example",
        kickoff: new Date(kickoff).toISOString(),
        recorded: kickoff - 3600000,
        base: forecast,
        context: forecast,
        headline: forecast,
        outcome: 0,
        events: [
          { key: "Goals 2.5", p: 0.6, actual: 3, mean: 2.37, line: 2.5 },
          { key: "player goals", line: 0.5, p: 0.2 },
        ],
      },
    ]),
  );
  // Browsers run the Vite module in strict mode. Sloppy eval hoists
  // block-scoped functions and can shadow unrelated minified imports.
  const script = d.querySelector('script[type="module"]');
  const bundle = fs.readFileSync(root + script.getAttribute("src"), "utf8");
  w.eval('"use strict";\n' + bundle);
  await tap("History");
  await expectText(/Before kickoff/);
  await expectText(/Most confident 85%/);
  await expectText(/Football events · 85% coverage/);
  await expectText(/Insufficient coverage/);
  await expectText(/0\.63/);
  await expectText(/Most confident 80%/);
  const recorded = JSON.parse(
    w.localStorage.getItem("pv-journal") ?? "[]",
  ).filter((r) => r.id !== "settled-example");
  assert.ok(
    recorded.length &&
      recorded.every(
        (r) => r.recorded < Date.parse(r.kickoff) && r.headline.length === 3,
      ),
  );
  assert.equal(new Set(recorded.map((r) => r.id)).size, recorded.length);
  await tap("Matches");
  await tap("Basketball");
  await tap("Save Team One vs Team Two");
  await tap("Saved");
  await tap("Open Team One vs Team Two");
  await expectText(/Median score/);
  await expectText(/Live score and clock/);
  await tap("Stats");
  await expectText(/Assisted baskets/);
  await tap("Simulate");
  await tap("Fast pace");
  await expectText(/Scenario · Fast pace/);
  await tap("Stats");
  await expectText(/Scenario · Fast pace/);
  await tap("Reset scenario");
  assert.doesNotMatch(d.body.textContent, /Scenario · Fast pace/);
  await tap("Simulate");
  await tap("Baseline");
  await tap("Tactics");
  assert.match(d.body.textContent, /Shot profile/);
  await tap("Markets");
  await expectText(/First half/);
  await tap("Raise Total points");
  await tap("Overview");
  await tap("Pin winner · Team One");
  await tap("← Basketball");
  await tap("Results");
  await expectText(/90–88/);
  await tap("Open Team One vs Team Two");
  await expectText(/longest unanswered run/);
  await tap("Players");
  await expectText(/First Guard/);
  assert.ok(d.querySelector('td[aria-label="First Guard PTS 22"]'));
  await tap("Timeline");
  await expectText(/Technical foul/);
  await tap("← Basketball");
  await tap("Tennis");
  await expectText(/Player One\s*WTA #1/);
  await tap("Open Player One vs Player Two");
  assert.deepEqual(
    [...d.querySelectorAll(".match-hero .tennis-rank")].map(
      (el) => el.textContent,
    ),
    ["WTA #1", "WTA #2"],
  );
  await expectText(/Winner only · estimated from both tour ranks/);
  await tap("Pin winner · Player Two");
  await tap("← Tennis");
  await tap("Results");
  await tap("Open Player One vs Player Two");
  await expectText(/Games won in each set/);
  await expectText(/6–3\s+6–2/);
  await tap("← Tennis");
  await tap("Archive");
  await tap("With point log");
  const archived = [...d.querySelectorAll("[aria-label]")].find((el) =>
    el
      .getAttribute("aria-label")
      ?.startsWith("Open Lorenzo Musetti vs Rafael Jodar"),
  );
  assert.ok(archived);
  assert.match(archived.textContent, /Lorenzo Musetti\s*ATP #\d+ at event/);
  await tap(archived.getAttribute("aria-label"));
  await tap("Points");
  assert.match(d.body.textContent, /S1 · /);
  await tap("← Tennis");
  await tap("Results");
  await tap("Bet slip");
  await tap("NBA");
  assert.match(d.body.textContent, /Basketball builder/);
  await tap("Tennis");
  assert.match(d.body.textContent, /Tennis builder/);
  await tap("Mixed");
  assert.match(d.body.textContent, /All 2 to land/);
  assert.equal(
    d.querySelector('nav [aria-current="page"]').getAttribute("aria-label"),
    "Bet slip",
  );
  await tap("Remove Player Two");
  await tap("Remove Team One");
  await tap("Football");
  await tap("Build slip");
  await expectText(/Use full draft/);
  const draftButton = [...d.querySelectorAll("button")].find((b) =>
    b.textContent.includes("Use full draft"),
  );
  draftButton.click();
  await wait(100);
  await expectText(/Your draft/);
  await expectText(/Break-even at (estimated|combined) odds/);
  const editor = d.querySelector(".slip-row.selected details");
  assert.ok(editor);
  editor.open = true;
  const price = editor.querySelector("input");
  const setPrice = async (value) => {
    Object.getOwnPropertyDescriptor(
      w.HTMLInputElement.prototype,
      "value",
    ).set.call(price, value);
    price.dispatchEvent(new w.Event("input", { bubbles: true }));
    await wait(100);
  };
  await setPrice("1.1");
  assert.ok(editor.querySelector("button").disabled);
  await setPrice("1,72");
  assert.ok(!editor.querySelector("button").disabled);
  editor.querySelector("button").click();
  await wait(100);
  assert.match(d.querySelector(".slip-pick").textContent, /Yours 1.72/);
  await tap("Reset to shortlist");
  assert.doesNotMatch(d.body.textContent, /Yours 1.72/);
  const library = JSON.parse(w.localStorage.getItem("pv-courts"));
  assert.deepEqual(library.picks, {});
  assert.ok(library.saved["NBA:12"]);
  await tap("Matchup");
  await tap("Tennis");
  await tap("WTA");
  await tap("Swap sides");
  await tap("Run model");
  assert.match(d.body.textContent, /Hypothetical/);
  await tap("Tactics");
  assert.match(d.body.textContent, /Serve & return plan/);
  await tap("← Matchup");
  await tap("Football");
  await tap("Matches");
  await tap("Football");
  await expectText(/Warnings/);
  await tap("Results");
  await expectText(/Match report/);
  assert.ok(d.querySelector(".game-report"));
  await tap("Games");
  const fixture = d.querySelector(".ticket-open");
  assert.ok(fixture);
  fixture.click();
  await expectText(/Game momentum/);
  const bars = d.querySelectorAll(".momentum .projected, .momentum .actual");
  assert.equal(bars.length, 90);
  assert.equal(new Set([...bars].map((bar) => bar.style.left)).size, 90);
  await tap("Simulate");
  await expectText(/Home \/ Draw \/ Away/);
  const score = () =>
    [...d.querySelectorAll(".score-edit .stepper strong")].map((el) =>
      Number(el.textContent),
    );
  assert.deepEqual(score(), [0, 0]);
  const goalButtons = d.querySelectorAll(
    '.score-edit [aria-label^="Add goal"]',
  );
  assert.equal(goalButtons.length, 2);
  assert.ok(goalButtons[0].disabled);
  await tap("HT");
  await tap("Next minute");
  await expectText(/Minute 46′/);
  await tap(goalButtons[1].getAttribute("aria-label"));
  assert.deepEqual(score(), [0, 1]);
  await tap("Reset scenario");
  await expectText(/Minute 0′/);
  assert.deepEqual(score(), [0, 0]);
  await tap("Markets");
  await expectText(/Est\. [0-9]+\.[0-9]{2}/);
  await tap("Results");
  await expectText(/Match report/);
  await tap("Simulate");
  assert.ok(!d.querySelector(".game-report"));
  await tap("Report");
  await expectText(/Match report/);
  await tap("History");
  assert.ok(d.querySelector(".benchmark-tabs"));
  await tap("Settings");
  assert.ok(d.querySelector(".settings details"));
  console.log(
    "Standalone sport switch, results, saves, picks and SectionBar passed",
  );
})()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => w.close());
