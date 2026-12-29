import assert from "node:assert/strict";
import { armorReduction, degrade, fumbleWeapon, isMaximumDamage, longRange, wearGarb, fallbackCostFactor, garbSpeed } from "../module/gear-rules.mjs";

assert.equal(degrade("intact"), "damaged");
assert.equal(degrade("intact", 2), "broken");
assert.equal(degrade("damaged", 2), "shattered");
assert.deepEqual(fumbleWeapon({ sturdy: true }), { state: "intact", strain: 1 });
assert.deepEqual(fumbleWeapon({ sturdy: true, strain: 1 }), { state: "damaged", strain: 0 });
assert.equal(fumbleWeapon({ fragile: true }).state, "broken");
assert.equal(fumbleWeapon({ fragile: true, state: "broken" }).state, "shattered");
assert.equal(armorReduction({ state: "damaged", armor: 14, dex: 2 }), 1);
assert.equal(armorReduction({ state: "broken", armor: 14, dex: 2 }), 4);
assert.equal(armorReduction({ state: "broken", armor: 14, dex: -1 }), 2);
assert.equal(armorReduction({ state: "broken", shield: 1, isShield: true }), 1);
assert.equal(armorReduction({ state: "broken", armor: 0 }), 0);
const die = result => ({ dice: [{ faces: 8, results: [{ active: true, result }] }] });
assert.ok(isMaximumDamage([die(8)]));
assert.ok(!isMaximumDamage([die(7)]));
assert.ok(!isMaximumDamage([{ dice: [] }]));
assert.equal(longRange(60, 20, 0), 70);
assert.equal(longRange(60, 0, 25), 50);

assert.deepEqual(wearGarb({ sturdy: true }), { state: "intact", strain: 1 });
assert.deepEqual(wearGarb({ sturdy: true, strain: 1 }), { state: "damaged", strain: 0 });
assert.deepEqual(wearGarb({ sturdy: true, stages: 2 }), { state: "damaged", strain: 0 });
assert.deepEqual(wearGarb({ stages: 2 }), { state: "broken", strain: 0 });

const garb = (property, value, mode="") => ({
  properties: new Set([property]),
  [property === "lit" ? "light" : "burdensome"]: { value, mode }
});
assert.equal(garbSpeed([garb("lit", 5), garb("lit", 10)], "walk"), 10);
assert.equal(garbSpeed([garb("lit", 5), garb("bur", 10)], "walk"), -5);
assert.equal(garbSpeed([garb("bur", 5), garb("bur", 15, "swim")], "swim"), -15);
assert.equal(garbSpeed([garb("bur", 15, "swim")], "walk"), 0);
assert.equal(fallbackCostFactor(30, -5), 1.5);
assert.equal(fallbackCostFactor(30, -15), Infinity);

console.log("gear: ok");
