import snapshot from "./snapshot.json" with { type: "json" };

// Fixtures may only run inside the offline jsdom harness, never on a device.
if (
  "testOnly" in snapshot &&
  !(
    typeof window !== "undefined" &&
    window.location?.origin === "https://test.local" &&
    "__PARISPORT_TEST__" in window
  )
) {
  throw Error(
    "Synthetic test fixtures cannot run as forecasts. Restore a real pack per docs/local-data.md.",
  );
}
