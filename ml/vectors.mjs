// Reuse the phone's pre-match feature calculation. Never train on post-match vectors.
import { trainSpecialists } from "../packages/model/specialists.ts";
import { perspectives } from "../packages/model/tree.ts";
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { epoch } from "../packages/model/fit.ts";
for (const [k, v] of Object.entries({
  ...JSON.parse(snapshot.training),
  ...JSON.parse(snapshot.world),
})) {
  const rows = trainSpecialists(v, epoch(snapshot.asOf)).matches;
  for (const { day, vector, score } of rows)
    perspectives(vector, k).forEach((x, i) =>
      process.stdout.write([day, score[i], ...x].join(",") + "\n"),
    );
}
