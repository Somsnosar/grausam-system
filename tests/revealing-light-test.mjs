import assert from "node:assert/strict";
import { lightRevealSources } from "../module/revealing-light.mjs";

const light = (flags, active) => ({
  document: { getFlag: (s, k) => flags[k] }, lightSource: { active, shape: "area" }
});
globalThis.canvas = { lighting: { placeables: [
  light({ reveals: true, insightReduction: 3 }, true),
  light({ reveals: true }, true),
  light({ reveals: false, insightReduction: 3 }, true),
  light({ reveals: true, insightReduction: 3 }, false)
] } };

assert.deepEqual(lightRevealSources(2), [
  { insight: 2, reduction: 3, shape: "area" }, { insight: 2, reduction: 0, shape: "area" }
]);
console.log("revealing light: ok");
