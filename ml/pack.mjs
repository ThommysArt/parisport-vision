// Offline only. Never fetch, infer redistribution rights or overwrite a different pack.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { files } from "./pack-files.mjs";
const [action, path] = process.argv.slice(2);
if (
  !["save", "restore", "check"].includes(action) ||
  (!path && action !== "check")
)
  throw Error("Use node ml/pack.mjs save DIR | restore DIR | check");
const local = "packages/model";
const src = action === "restore" ? path : local;
const dest = action === "save" ? path : local;
const data = new Map();
for (const name of files) {
  const file = join(src, name);
  if (!existsSync(file))
    throw Error("Missing " + file + ". See docs/local-data.md");
  const bytes = readFileSync(file);
  const value = JSON.parse(bytes);
  if (!value || typeof value !== "object" || value.testOnly)
    throw Error("Expected real data in " + file);
  const out = join(dest, name);
  if (existsSync(out)) {
    if (!bytes.equals(readFileSync(out)))
      throw Error("Refusing to overwrite " + out);
  } else data.set(out, bytes);
}
if (action !== "check") {
  mkdirSync(dest, { recursive: true, mode: 0o700 });
  for (const [file, bytes] of data)
    writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
}
console.log("Verified " + files.length + " pack files. Wrote " + data.size);
