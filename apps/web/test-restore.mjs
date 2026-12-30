// Exercise the real browser loading code in an isolated Vite module runner.
// Simulate a successful local fit with one post-release result per pool.
import assert from "node:assert/strict";
import { createServer } from "vite";
import snapshot from "../../packages/model/snapshot.json" with { type: "json" };

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { loadModel } = await server.ssrLoadModule("/src/model.ts");
  const day = 86400000;
  const initial = Date.parse(snapshot.asOf);
  const last = initial + 2 * day;
  const archive = {
    ...JSON.parse(snapshot.training),
    ...JSON.parse(snapshot.world),
  };
  const results = Object.fromEntries(
    Object.entries(archive).map(([code, rows]) => {
      const [, home, away] = rows[0];
      return [code, [[initial / day + 1, home, away, 3, 0, -1, -1, 1, 0]]];
    }),
  );
  const stored = JSON.stringify({
    bundled: "web-1-" + snapshot.asOf,
    results,
    last,
    lastDownload: last,
    runs: [],
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key) => (key === "pv-model" ? stored : null) },
  });
  Date.now = () => last;
  const loaded = await loadModel();
  assert.equal(loaded.last, last);
  for (const code of Object.keys(archive)) {
    assert.equal(
      loaded.leagues[code].last,
      new Date(initial + day).toISOString().slice(0, 10),
      code,
    );
  }
  console.log("Restored post-release ratings for every pool");
} finally {
  await server.close();
}
