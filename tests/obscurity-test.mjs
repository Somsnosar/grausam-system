import assert from "node:assert/strict";

// mocks for foundry and pixi globals
class Graphics {
  calls = [];
  beginFill() { this.calls.push("fill"); return this; }
  drawRect() { this.calls.push("rect"); return this; }
  beginHole() { this.calls.push("hole"); return this; }
  drawPolygon() { this.calls.push("polygon"); return this; }
  endHole() { return this; }
  endFill() { return this; }
}
class Sprite { constructor(texture) { this.texture = texture; this.anchor = { copyFrom: () => {} }; } }
globalThis.PIXI = {
  Graphics, Sprite, Point: class { constructor(x, y) { this.x = x; this.y = y; } },
  Circle: class { constructor(x, y, r) { Object.assign(this, { x, y, r }); } toPolygon() { return { circle: [this.x, this.y, this.r] }; } }
};
const node = (contour, childs = []) => ({ Contour: () => contour, Childs: () => childs });
const square = size => [{ X: 0, Y: 0 }, { X: size, Y: 0 }, { X: size, Y: size }];
globalThis.ClipperLib = {
  Clipper: class {
    static Orientation() { return true; }
    AddPath() {}
    AddPaths() {}
    Execute(type, tree) { tree.Childs = () => [node(square(900), [node(square(100))])]; }
  },
  PolyTree: class {}, PolyType: {}, PolyFillType: {}, ClipType: {}
};
const sightCalls = [];
globalThis.CONFIG = { Canvas: { polygonBackends: { sight: { create: (origin, cfg) => { sightCalls.push(cfg); return { walls: true }; } } } } };
globalThis.canvas = { dimensions: { distancePixels: 20 }, stage: {}, tokens: { placeables: [], controlled: [] }, tiles: { placeables: [] }, lighting: { placeables: [] } };
globalThis.foundry = { canvas: { loadTexture: async src => ({ src }) } };
globalThis.game = { user: { isGM: false } };
const m = await import("../module/obscurity.mjs");

const doc = (flags = {}, actor) => ({ actor, getFlag: (s, k) => flags[k] });
const npc = cr => ({ type: "npc", system: { details: { cr } } });
const pc = level => ({ type: "character", system: { details: { level } } });
const ins = mod => ({ system: { abilities: { ins: { mod } } } });

// a target needs a fake image; its dc is the default unless set
assert.equal(m.targetSettings({ document: doc({ insightDC: 15 }) }), null);
assert.deepEqual(m.targetSettings({ document: doc({ fakeImage: "f.webp" }, npc(8)) }), { fake: "f.webp", dc: 0 });
assert.deepEqual(m.targetSettings({ document: doc({ fakeImage: "f.webp", insightDC: 20 }, npc(8)) }), { fake: "f.webp", dc: 20 });

// viewers: players through owned tokens, a gm through selected characters only
const owned = { isOwner: true, actor: pc(3) }, other = { isOwner: false, actor: pc(3) };
const selectedNpc = { actor: npc(1) }, selectedPc = { actor: pc(3) };
canvas.tokens.placeables = [owned, other];
assert.deepEqual(m.viewerTokens(), [owned]);
game.user.isGM = true; canvas.tokens.controlled = [selectedNpc, selectedPc];
assert.deepEqual(m.viewerTokens(), [selectedPc]);
game.user.isGM = false;

// vision sources use each token's own insight, so a summon can out-see its master
const master = { actor: ins(1), vision: { active: true, los: "masterVision" } };
const summon = { actor: ins(6), vision: { active: true, los: "summonVision" } };
const blind = { actor: ins(9), vision: { active: false, los: "x" } };
canvas.tokens.placeables = [master, summon, blind];
assert.deepEqual(m.revealSources([master, summon, blind]), [
  { insight: 1, reduction: 0, shape: "masterVision" }, { insight: 6, reduction: 0, shape: "summonVision" }
]);

// effect areas lower the dc for the viewer's best insight; walls use a sight polygon
const lantern = { center: { x: 100, y: 200 }, actor: { flags: { dnd5e: { reveal: { radius: 15, reduction: 3 } } } } };
const walled = { center: { x: 0, y: 0 }, actor: { flags: { dnd5e: { reveal: { radius: 10, reduction: 1, walls: true } } } } };
canvas.tokens.placeables = [lantern, walled];
const areas = m.revealSources([master, summon]).slice(2);   // vision sources come first
assert.deepEqual(areas[0], { insight: 6, reduction: 3, shape: { circle: [100, 200, 300] } });   // 15 ft * 20 px
assert.deepEqual(areas[1], { insight: 6, reduction: 1, shape: { walls: true } });
assert.equal(sightCalls[0].radius, 200);

// overlay decisions
const meshOf = () => {
  const children = [];
  return { texture: { width: 100, height: 100 }, anchor: {}, children, toLocal: p => p,
    addChild(c) { children.push(c); }, };
};
const placeable = (flags, mesh) => ({ document: doc(flags, undefined), mesh });
const mark = child => { child.destroy = function () { this.destroyed = true; }; return child; };
const fakeFlags = { fakeImage: "fake.webp", insightDC: 12 };

// no fake image: nothing drawn
let mesh = meshOf(); await m.refreshOverlay(placeable({}, mesh)); assert.equal(mesh.children.length, 0);

// gm with nothing selected sees the true form
game.user.isGM = true; canvas.tokens.controlled = [];
mesh = meshOf(); await m.refreshOverlay(placeable(fakeFlags, mesh)); assert.equal(mesh.children.length, 0);
game.user.isGM = false;

// player who cannot beat the dc sees the plain fake image, with no holes
const weak = { isOwner: true, actor: ins(2), vision: { active: true, los: { points: [0, 0, 10, 0, 10, 10] } } };
canvas.tokens.placeables = [weak];
mesh = meshOf(); await m.refreshOverlay(placeable(fakeFlags, mesh));
assert.equal(mesh.children.length, 1); assert.equal(mesh.children[0].texture.src, "fake.webp");

// player who can beat the dc gets the fake image with a hole where they see
const strong = { isOwner: true, actor: ins(13), vision: { active: true, los: { points: [0, 0, 10, 0, 10, 10] } } };
canvas.tokens.placeables = [strong];
mesh = meshOf(); await m.refreshOverlay(placeable(fakeFlags, mesh));
assert.equal(mesh.children.length, 2);
const mask = mesh.children.find(c => c instanceof Graphics);
assert.deepEqual(mask.calls, ["fill", "polygon", "hole", "polygon"]);
assert.equal(mesh.children.find(c => c instanceof Sprite).mask, mask);
console.log("obscurity integration: ok");
