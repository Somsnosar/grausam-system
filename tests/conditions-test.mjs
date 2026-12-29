import assert from "node:assert/strict";
import {
  attackModifiers, derivedConditions, failsSave, forcesCritical, isLockedByBroken
} from "../module/conditions-rules.mjs";
import { afflicted, DISEASES, diseaseItemData } from "../module/diseases-rules.mjs";

const set = (...values) => new Set(values);
assert.deepEqual(attackModifiers({ attacker: set(), target: set("prone"), adjacent: true }),
  { advantage: true, disadvantage: false });
assert.deepEqual(attackModifiers({ attacker: set(), target: set("prone") }),
  { advantage: false, disadvantage: true });
assert.deepEqual(attackModifiers({ attacker: set("restrained"), target: set("stunned") }),
  { advantage: true, disadvantage: true });
assert.equal(attackModifiers({ attacker: set("invisible"), attackerSeen: true }).advantage, false);
assert.ok(failsSave(set("stunned"), "dex"));
assert.ok(!failsSave(set("stunned"), "con"));
assert.ok(forcesCritical(set("unconscious"), true));
assert.ok(!forcesCritical(set("stunned"), true));
assert.deepEqual(derivedConditions({ wounds: [{ treatment: "mended", infection: null }] }),
  { fatigued: false, wounded: false, infected: false });
assert.deepEqual(derivedConditions({ insanity: 1, wounds: [{ treatment: "untreated", infection: "x" }] }),
  { fatigued: true, wounded: true, infected: true });
assert.ok(isLockedByBroken({ type: "feat", featureType: "race" }));
assert.ok(!isLockedByBroken({ type: "weapon" }));
assert.ok(afflicted(DISEASES.map(diseaseItemData), "typhoid-fever"));
assert.ok(afflicted(DISEASES.map(diseaseItemData), "the-morbs"));

console.log("conditions: ok");

const { CONDITION_PAGES } = await import("../module/conditions-rules.mjs");
assert.equal(CONDITION_PAGES.length, 21);
assert.equal(new Set(CONDITION_PAGES.map(page => page._id)).size, 21);
assert.ok(CONDITION_PAGES.every(page => /^[a-z0-9]{16}$/.test(page._id) && !page.text.content.includes("[[")));
console.log("condition pages: ok");
