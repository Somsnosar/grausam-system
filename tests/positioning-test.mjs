import assert from "node:assert/strict";
import { areOpposite, hasHighGround, isShielded, isSurrounding, reachDistance }
  from "../module/positioning-rules.mjs";
import { pushOffset } from "../module/terrain-regions.mjs";

const at = (col, row, cells=1, size=2) => ({ x: col * 100, y: row * 100, w: cells * 100, h: cells * 100, size });
const target = at(1, 1);

assert.ok(areOpposite(at(0, 1), at(2, 1), target));
assert.ok(areOpposite(at(1, 0), at(1, 2), target));
assert.ok(areOpposite(at(0, 0), at(2, 2), target));
assert.ok(!areOpposite(at(0, 1), at(1, 0), target));
assert.ok(!areOpposite(at(0, 0), at(2, 0), target));
assert.ok(isSurrounding({ attacker: at(0, 1), allies: [at(2, 1)], target }));
assert.ok(!isSurrounding({ attacker: at(0, 1), allies: [at(3, 1)], target: at(1, 1, 2, 3) }));
assert.ok(isSurrounding({ attacker: at(0, 1), allies: [at(3, 1), at(1, 0)], target: at(1, 1, 2, 3) }));
assert.equal(reachDistance(at(0, 1), target, 100, 5), 5);
assert.equal(reachDistance(at(3, 1), target, 100, 5), 10);
assert.ok(hasHighGround({ attackerElevation: 10, targetElevation: 0, distance: 60, normalRange: 80 }));
assert.ok(!hasHighGround({ attackerElevation: 10, targetElevation: 0, distance: 100, normalRange: 80 }));
const box = (col, row, z=0) => ({ ...at(col, row), z, d: 5 });
const origin = { x: 50, y: 150, z: 2.5 };
assert.ok(isShielded(origin, box(4, 1), [box(2, 1)]));
assert.ok(!isShielded(origin, box(4, 1), [box(2, 3)]));
assert.ok(!isShielded(origin, box(4, 1), [box(0, 1)]));
assert.ok(!isShielded(origin, box(4, 1, 30), [box(2, 1)]));
assert.ok(isShielded(origin, box(4, 1, 30), [box(2, 1, 15)]));
assert.deepEqual(pushOffset("e", 100, 5), { x: 200, y: 0 });

console.log("positioning: ok");
