import assert from "node:assert/strict";
import {
  BASIC_SUBSTANCES, canPrepare, missingIngredients, onHand, planConsumption, temperament, temperamentOptions
}
  from "../module/suffumigation-rules.mjs";

const mix = (...pairs) => pairs.map(([substanceId, grams]) => ({ substanceId, grams }));

assert.equal(temperament(mix(["sulphur", 10], ["quicksilver", 20]), BASIC_SUBSTANCES), 0);
assert.deepEqual(temperamentOptions(temperament(mix(["sulphur", 10], ["potash", 30]), BASIC_SUBSTANCES)), [0, 1]);
assert.deepEqual(temperamentOptions(-0.5), [-1, 0]);
assert.equal(temperament(mix(["moss", 5]), BASIC_SUBSTANCES), null);
assert.equal(canPrepare(mix(["sulphur", 50])), true);
assert.equal(canPrepare(mix(["sulphur", 51])), false);
assert.equal(canPrepare([]), false);

const stacks = [
  { id: "a", name: "Sulphur", quantity: 6 },
  { id: "b", name: "Yellow Powder", substanceId: "sulphur", quantity: 10 },
  { id: "c", name: "pot ash", quantity: 4 }
];
assert.equal(onHand(stacks, BASIC_SUBSTANCES[0]), 16);
assert.deepEqual(missingIngredients(mix(["sulphur", 20]), BASIC_SUBSTANCES, stacks),
  [{ substanceId: "sulphur", grams: 4 }]);
assert.equal(planConsumption(mix(["agarwood", 1]), BASIC_SUBSTANCES, stacks), null);
assert.deepEqual(planConsumption(mix(["sulphur", 8], ["potash", 4]), BASIC_SUBSTANCES, stacks),
  { updates: [{ _id: "b", "system.quantity": 8 }], deletes: ["a", "c"] });

console.log("suffumigation: ok");
