import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { files } from "../ml/pack-files.mjs";

test("CI fixtures fail closed outside jsdom and cannot be exported as a release", async () => {
  await assert.rejects(
    import("../packages/model/requirePack.ts"),
    /Synthetic test fixtures/,
  );
  assert.throws(
    () =>
      execFileSync(process.execPath, ["ml/pack.mjs", "check"], {
        stdio: "pipe",
      }),
    /Expected real data/,
  );
});

test("pack round trip preserves bytes and preflights conflicts before writing", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "parisport-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const pack = (...args) =>
    execFileSync(process.execPath, [resolve("ml/pack.mjs"), ...args], {
      cwd,
      stdio: "pipe",
    });
  const local = join(cwd, "packages/model");
  mkdirSync(local, { recursive: true });
  for (const f of files)
    writeFileSync(join(local, f), JSON.stringify({ file: f }) + "\n");
  pack("save", "saved");
  rmSync(local, { recursive: true });
  pack("restore", "saved");
  for (const f of files)
    assert.deepEqual(
      readFileSync(join(local, f)),
      readFileSync(join(cwd, "saved", f)),
    );
  rmSync(join(local, files[0]));
  writeFileSync(join(local, files.at(-1)), "{}");
  assert.throws(() => pack("restore", "saved"), /Refusing to overwrite/);
  assert.throws(() => pack("check"), /Missing/);
});
