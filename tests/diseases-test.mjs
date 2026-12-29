import assert from "node:assert/strict";
import { DISEASES, diseaseItemData, hasDisease } from "../module/diseases-rules.mjs";

const items = DISEASES.map(diseaseItemData);
assert.equal(items.length, 20);
assert.equal(new Set(items.map(item => item._id)).size, 20);
assert.ok(items.every(item => /^[a-z0-9]{16}$/.test(item._id)));
assert.ok(hasDisease([items[0]], items[0]));
assert.ok(!hasDisease([items[0]], items[1]));

console.log("diseases: ok");
