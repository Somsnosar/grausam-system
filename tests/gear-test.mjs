import assert from "node:assert/strict";
import { armorReduction, degrade, fumbleWeapon, isMaximumDamage, longRange } from "../module/gear-rules.mjs";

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

console.log("gear: ok");
