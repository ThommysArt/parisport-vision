// Build only the web demo. Resolve every pack import from a virtual module,
// without reading, generating or replacing local training files.
import { build } from "vite";
import { files } from "../../../ml/pack-files.mjs";
import { basename, resolve } from "node:path";
import { existsSync } from "node:fs";

if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "preview")
  throw Error("The demo may only be deployed to Preview");
if (files.some((name) => existsSync(resolve("../../packages/model", name))))
  throw Error("Use a clean checkout without local data for a demo");

const prefix = "\0vision-demo:";
process.env.VISION_DEMO = "1";
await build({
  mode: "demo",
  plugins: [
    {
      name: "vision-demo",
      enforce: "pre",
      resolveId(source) {
        if (source === "./feedCache.ts" || source === "@vision/model/feedCache")
          return resolve("demo/feeds.js");
        const file = basename(source);
        if (files.includes(file)) return prefix + file.slice(0, -5);
      },
      load(id) {
        if (!id.startsWith(prefix)) return;
        const name = JSON.stringify(id.slice(prefix.length));
        return (
          'import pack from "/demo/pack.js"; export default pack[' + name + "];"
        );
      },
      transformIndexHtml() {
        return [
          {
            tag: "meta",
            attrs: { name: "robots", content: "noindex,nofollow" },
          },
          {
            tag: "meta",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content: "connect-src 'self'; img-src 'self' data:",
            },
          },
          {
            tag: "div",
            attrs: {
              role: "note",
              style:
                "text-align:center;padding:5px 8px;font:600 12px/1.35 system-ui;color:#162000;background:#bcff00",
            },
            children:
              "Interactive demo · Fictional matches, prices and results",
            injectTo: "body-prepend",
          },
        ];
      },
    },
  ],
});
