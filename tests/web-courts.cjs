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
Object.assign(w, {
  fetch: async (url) => feed(url, Date.now()),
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
  w.eval(
    fs.readFileSync(
      root + d.querySelector("script").getAttribute("src"),
      "utf8",
    ),
  );
  await tap("Basketball");
  await tap("Save Team One vs Team Two");
  await tap("Saved");
  await tap("Open Team One vs Team Two");
  assert.match(d.body.textContent, /Median score/);
  await tap("Stats");
  assert.match(d.body.textContent, /Assisted baskets/);
  await tap("Simulate");
  await tap("Fast pace");
  assert.match(d.body.textContent, /Scenario · Fast pace/);
  await tap("Baseline");
  await tap("Events");
  assert.match(d.body.textContent, /First half/);
  await tap("Raise Total points");
  await tap("Overview");
  await tap("Pin winner · Team One");
  await tap("Results");
  assert.match(d.body.textContent, /90–88/);
  await tap("Tennis");
  await tap("Open Player One vs Player Two");
  assert.match(d.body.textContent, /Current ATP/);
  await tap("Pin winner · Player Two");
  await tap("Results");
  assert.match(d.body.textContent, /6–3\s+6–2/);
  await tap("Bet slip");
  assert.equal(
    d.querySelector('nav [aria-current="page"]').getAttribute("aria-label"),
    "Bet slip",
  );
  await tap("Remove Player Two");
  await tap("Remove Team One");
  const library = JSON.parse(w.localStorage.getItem("pv-courts"));
  assert.deepEqual(library.picks, {});
  assert.ok(library.saved["NBA:12"]);
  await tap("Matches");
  await tap("Football");
  assert.match(d.body.textContent, /Warnings/);
  console.log(
    "Standalone sport switch, results, saves, picks and SectionBar passed",
  );
})()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => w.close());
