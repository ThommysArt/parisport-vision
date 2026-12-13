import { test } from "node:test";
import assert from "node:assert/strict";
import { formationRows } from "./formation.ts";

const xi = "G RB CD-R CD-L LB CM-R CM-L AM LW RW ST"
  .split(" ")
  .map((position) => ({ position }));
test("group starters from attack to keeper without rearranging the source", () => {
  const rows = formationRows(xi);
  assert.deepEqual(
    rows.map((row) => row.map((p) => p.position)),
    [
      ["ST"],
      ["LW", "AM", "RW"],
      ["CM-L", "CM-R"],
      ["LB", "CD-L", "CD-R", "RB"],
      ["G"],
    ],
  );
  assert.equal(xi[0].position, "G");
});
test("skip unreliable formations", () => {
  for (const players of [
    xi.slice(1),
    [...xi.slice(1), { position: "ST" }],
    [...xi.slice(0, 10), { position: "?" }],
  ])
    assert.deepEqual(formationRows(players), []);
});
