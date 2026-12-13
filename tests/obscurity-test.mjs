import assert from "node:assert/strict";

// mocks for foundry globals
globalThis.PIXI = { Circle: class { constructor(x, y, r) { Object.assign(this, { x, y, r }); } toPolygon() { return { circle: [this.x, this.y, this.r] }; } } };
const sightCalls = [];
globalThis.CONFIG = { Canvas: { polygonBackends: { sight: { create: (origin, cfg) => { sightCalls.push({ origin, cfg }); return { walls: true }; } } } } };
globalThis.canvas = { dimensions: { distancePixels: 20 }, tokens: { placeables: [], controlled: [] }, tiles: { placeables: [] } };
globalThis.game = { user: { isGM: false } };
const { defaultDC, targetSettings, viewerTokens, revealSources } = await import("../module/obscurity.mjs");

const doc = (flags = {}, actor) => ({ actor, getFlag: (s, k) => flags[k] });
const npc = cr => ({ type: "npc", system: { details: { cr } } });
const pc = level => ({ type: "character", system: { details: { level } } });

// derived dc: npcs use cr, characters use level, tiles and objects use 10
assert.equal(defaultDC(doc({}, npc(8))), 14);
assert.equal(defaultDC(doc({}, pc(5))), 12);
assert.equal(defaultDC(doc({}, undefined)), 10);

// target settings: needs the flag and an image; dc is derived unless set
assert.equal(targetSettings({ document: doc({ obscured: true }) }), null);
assert.equal(targetSettings({ document: doc({ obscuredImage: "a.webp" }) }), null);
assert.deepEqual(targetSettings({ document: doc({ obscured: true, obscuredImage: "a.webp" }, npc(8)) }), { image: "a.webp", dc: 14 });
assert.deepEqual(targetSettings({ document: doc({ obscured: true, obscuredImage: "a.webp", obscurityDC: 20 }, npc(8)) }), { image: "a.webp", dc: 20 });

// viewers: players see through owned tokens; a gm sees through selected characters only
const owned = { isOwner: true, actor: pc(3) }, other = { isOwner: false, actor: pc(3) };
const selectedNpc = { actor: npc(1) }, selectedPc = { actor: pc(3) };
canvas.tokens.placeables = [owned, other];
assert.deepEqual(viewerTokens(), [owned]);
game.user.isGM = true;
canvas.tokens.controlled = [selectedNpc, selectedPc];
assert.deepEqual(viewerTokens(), [selectedPc]);
game.user.isGM = false;

// sources: vision, with each token's own insight (a summon can be higher than its master)
const master = { actor: { system: { abilities: { ins: { mod: 1 } } } }, vision: { active: true, shape: "masterVision" } };
const summon = { actor: { system: { abilities: { ins: { mod: 6 } } } }, vision: { active: true, shape: "summonVision" } };
const blind = { actor: { system: { abilities: { ins: { mod: 9 } } } }, vision: { active: false, shape: "x" } };
canvas.tokens.placeables = [master, summon, blind];
assert.deepEqual(revealSources([master, summon, blind]), [
  { insight: 1, shape: "masterVision" }, { insight: 6, shape: "summonVision" }
]);

// effect sources: circle by default, sight polygon with walls, own insight unless overridden
const lantern = { center: { x: 100, y: 200 }, actor: { flags: { dnd5e: { reveal: { radius: 15, insight: 5 } } }, system: {} } };
const walled = { center: { x: 0, y: 0 }, actor: { flags: { dnd5e: { reveal: { radius: 10, walls: true } } }, system: { abilities: { ins: { mod: 2 } } } } };
const stranger = { center: { x: 0, y: 0 }, actor: { flags: { dnd5e: { reveal: { radius: 30, insight: 9 } } }, system: {} } };
const shared = { center: { x: 5, y: 5 }, actor: { flags: { dnd5e: { reveal: { radius: 5, insight: 4, public: true } } }, system: {} } };
canvas.tokens.placeables = [lantern, walled, stranger, shared];
const found = revealSources([lantern, walled]);
assert.deepEqual(found[0], { insight: 5, shape: { circle: [100, 200, 300] } });   // 15 ft * 20 px
assert.deepEqual(found[1], { insight: 2, shape: { walls: true } });
assert.equal(sightCalls[0].cfg.radius, 200);
assert.deepEqual(found[2], { insight: 4, shape: { circle: [5, 5, 100] } });       // public: seen by everyone
assert.equal(found.length, 3);                                                     // the stranger's effect is not ours
console.log("obscurity integration: ok");
