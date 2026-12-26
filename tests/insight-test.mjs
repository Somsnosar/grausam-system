import assert from "node:assert/strict";
import * as I from "../module/insight.mjs";

assert.equal(I.INSIGHT_DC, 0);
assert.equal(I.canPerceive(3, I.INSIGHT_DC), true);
assert.equal(I.canPerceive(0, I.INSIGHT_DC), false);

// insight must be higher than the dc, not equal
assert.equal(I.canPerceive(12, 12), false);
assert.equal(I.canPerceive(13, 12), true);

// a reveal area lowers the dc
assert.equal(I.canPerceive(9, 13), false);
assert.equal(I.canPerceive(9, 13, 5), true);

// each source is judged on its own: a summon can out-see its master
const sources = [
  { insight: 0, reduction: 0, shape: "master" },
  { insight: 14, reduction: 0, shape: "summon" },
  { insight: 9, reduction: 5, shape: "lantern" }
];
assert.deepEqual(I.revealingShapes(sources, 13), ["summon", "lantern"]);
assert.deepEqual(I.revealingShapes(sources, 14), []);
assert.deepEqual(I.revealingShapes([], 10), []);
console.log("insight rules: ok");
