import { Resvg } from "@resvg/resvg-js";
import { readFileSync, writeFileSync } from "node:fs";
const path = (file) => new URL(file, import.meta.url);
const svg = readFileSync(path("vision.svg"), "utf8");
const foreground = svg
  .replace(/<rect.*?\/>/, "")
  .replace('viewBox="0 0 100 100"', 'viewBox="-21 -21 142 142"');
for (const [file, source] of Object.entries({ icon: svg, foreground }))
  writeFileSync(path(file + ".png"), new Resvg(source).render().asPng());
