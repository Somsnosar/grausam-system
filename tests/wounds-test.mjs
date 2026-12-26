import assert from "node:assert/strict";
import * as R from "../module/wounds-rules.mjs";

const wound = (id, treatment="untreated", infection=null) => ({ id, source: "", treatment, infection });
const dice = (...values) => async () => values.shift();

assert.equal(R.isWoundingDamage(20, 40), true);
assert.equal(R.isWoundingDamage(19, 40), false);
assert.equal(R.totalPenalty([wound("a"), wound("b", "treated")]), 10);
assert.equal(R.totalPenalty([wound("a"), wound("b", "mended", "goreFountain")]), 8);
assert.equal(R.totalPenalty([wound("a")], 2), 7);
assert.equal(R.treatmentDC([wound("a"), wound("b", "treated")]), 12);

let rest = await R.restWounds([wound("a", "treated"), wound("b", "treated", "lamprey")], { longRest: true, roll: dice() });
assert.deepEqual(rest.wounds, [wound("b", "mended", "lamprey")]);
rest = await R.restWounds([wound("a", "treated")], { longRest: false, roll: dice() });
assert.deepEqual(rest.wounds, [wound("a", "treated")]);
rest = await R.restWounds([wound("a"), wound("b")], { longRest: false, roll: dice(10, 3, 11) });
assert.deepEqual(rest.wounds, [wound("a", "untreated", "oculera"), wound("b")]);
rest = await R.restWounds([wound("a"), wound("b")], { longRest: true, roll: dice(1, 10) });
assert.deepEqual(rest.wounds, [wound("a", "treated"), wound("b", "treated")]);
assert.deepEqual(R.updateWound([wound("a", "mended", "slug")], "a", { infection: null }), []);
console.log("wound rules: ok");
