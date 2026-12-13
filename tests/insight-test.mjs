import assert from "node:assert/strict";
import * as I from "../module/insight.mjs";

// dc from level or cr
assert.equal(I.obscurityDC(0), 10);
assert.equal(I.obscurityDC(5), 12);
assert.equal(I.obscurityDC(0.125), 10);
assert.equal(I.obscurityDC(undefined), 10);

// disadvantage at exactly 10 below
assert.equal(I.insightDisadvantage(2, 12), true);
assert.equal(I.insightDisadvantage(3, 12), false);

// passive insight, with and without disadvantage
assert.equal(I.passiveInsight(5, 12), 15);
assert.equal(I.passiveInsight(2, 12), 7);

// perceived at or above the dc
assert.equal(I.isPerceived(12, 12), true);
assert.equal(I.isPerceived(11, 12), false);

// insight 4 perceives dc 13 (9 below, no disadvantage); insight 3 does not (10 below, disadvantage)
assert.equal(I.sourcePerceives({ insight: 4 }, 13), true);
assert.equal(I.sourcePerceives({ insight: 3 }, 13), false);

// shared vision: a summon with higher insight reveals what its master cannot
const sources = [{ insight: 0, shape: "master" }, { insight: 6, shape: "summon" }, { insight: 4, shape: "lantern" }];
assert.deepEqual(I.revealingShapes(sources, 15), ["summon"]);
assert.deepEqual(I.revealingShapes(sources, 13), ["summon", "lantern"]);
assert.deepEqual(I.revealingShapes([], 10), []);
console.log("insight rules: ok");
