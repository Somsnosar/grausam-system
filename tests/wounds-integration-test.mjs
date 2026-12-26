import assert from "node:assert/strict";

const hooks = {};
globalThis.Hooks = { on: (n, f) => hooks[n] = f, call: () => true, callAll: () => {} };
let ids = 0;
globalThis.foundry = { utils: { deepClone: structuredClone, randomID: () => `w${ids++}` } };
globalThis.game = { dnd5e: {}, i18n: { localize: k => k } };
globalThis.CONFIG = { DND5E: { conditionTypes: { blinded: {}, deafened: {} } } };
Math.clamp = (v, a, b) => Math.min(Math.max(v, a), b);

const source = { max: 40, value: 40 };
const Fields = { prepareHitPoints(hp) { hp.effectiveMax = hp.max; } };
class Actor {
  type = "character";
  flags = {};
  effects = [];
  system = { _source: { attributes: { hp: { value: source.value } } }, attributes: {} };
  constructor() { this.prepare(); }
  getRollData() { return {}; }
  prepare() {
    const hp = { max: source.max, value: this.system._source.attributes.hp.value, tempmax: 0 };
    Fields.prepareHitPoints.call({ parent: this }, hp);
    this.system.attributes.hp = hp;
  }
  async update(changes) {
    if ( changes["flags.dnd5e.wounds"] ) this.flags.dnd5e = { wounds: changes["flags.dnd5e.wounds"] };
    if ( "system.attributes.hp.value" in changes ) {
      this.system._source.attributes.hp.value = changes["system.attributes.hp.value"];
    }
    this.prepare();
  }
}
CONFIG.Actor = { documentClass: Actor };

const { registerWoundHooks } = await import("../module/wounds.mjs");
class Sheet {
  tabGroups = { primary: "effects" };
  _addDocument() { return "effect created"; }
}
let choice = null;
class Dialog {
  static PARTS = {};
  constructor(options) { this.options = options; }
  addEventListener(type, listener) { this.onClose = listener; }
  async close() { this.onClose(); }
}
registerWoundHooks({ AttributesFields: Fields, Dialog5e: Dialog, sheetClasses: [Sheet] });
const actor = new Actor();

await hooks["dnd5e.applyDamage"](actor, 19, {});
assert.equal(game.dnd5e.wounds.get(actor).length, 0);
await hooks["dnd5e.applyDamage"](actor, 20, {});
assert.equal(actor.system.attributes.hp.max, 35);
assert.equal(actor.system._source.attributes.hp.value, 35);
assert.equal(actor.getRollData().wounds.untreated, 1);

await game.dnd5e.wounds.change(actor, "w0", { treatment: "treated" });
await hooks["dnd5e.restCompleted"](actor, { type: "long" });
assert.equal(actor.system.attributes.hp.max, 40);
assert.equal(actor.system.attributes.hp.value, 40);
const effects = [];
actor.createEmbeddedDocuments = async (type, data) => effects.push(...data);
await game.dnd5e.wounds.add(actor, { infection: "oculera" });
assert.deepEqual(effects.map(e => e.statuses), [["blinded"]]);
const created = [];
globalThis.ActiveEffect = { implementation: { create: async data => created.push(data) } };
const sheet = new Sheet();
sheet.actor = actor;
sheet._renderChild = dialog => choice
  ? dialog.options.form.handler({}, { checkValidity: () => true }, { object: choice })
  : dialog.close();
const before = game.dnd5e.wounds.get(actor).length;
choice = { type: "wound", name: "Serrated blade" };
await sheet._addDocument();
assert.equal(game.dnd5e.wounds.get(actor).length, before + 1);
assert.equal(game.dnd5e.wounds.get(actor).at(-1).source, "Serrated blade");
choice = { type: "effect", name: "" };
await sheet._addDocument();
assert.equal(created[0].name, "DND5E.EffectNew");
choice = null;
await sheet._addDocument();
assert.equal(created.length, 1);
console.log("wounds integration: ok");
