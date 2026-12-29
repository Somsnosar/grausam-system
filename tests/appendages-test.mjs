import assert from "node:assert/strict";
import { blockingLimbs, downedDamage, dropOutcome, hitPointPenalty, speedMultiplier }
  from "../module/appendages-rules.mjs";

const hooks = {};
const messages = [];
let answers = [];
globalThis.Hooks = { on: (n, f) => hooks[n] = f };
globalThis.foundry = { applications: { api: { DialogV2: { wait: async () => answers.shift() } } } };
globalThis.game = { dnd5e: {}, userId: "gm", user: { id: "gm" }, users: [], i18n: { localize: k => k, format: k => k } };
globalThis.ChatMessage = { getSpeaker: () => ({}), create: async data => messages.push(data.content) };
globalThis.CONFIG = { queries: {}, DND5E: { movementTypes: { walk: {}, fly: {} } } };
globalThis.ui = { notifications: { warn: () => {} } };
globalThis.Roll = class { async evaluate() { return { total: 2 }; } };
Math.clamp = (v, a, b) => Math.min(Math.max(v, a), b);

const Fields = {
  prepareHitPoints(hp) { hp.effectiveMax = hp.max; },
  prepareMovement() {},
  onUpdateHP() {}
};
class Actor {
  type = "character";
  flags = { dnd5e: {} };
  statuses = new Set();
  uuid = "a";
  name = "A";
  system = { _source: { attributes: { hp: { value: 0 } } }, abilities: { str: { proficient: 1 }, dex: { proficient: 0 } },
    attributes: { death: { failure: 0 }, hp: { value: 40, effectiveMax: 40 } } };
  rollDeathSave() { return "rolled"; }
  async _rest() {}
  testUserPermission() { return false; }
  async toggleStatusEffect(id, { active }) { this.statuses[active ? "add" : "delete"](id); }
  async update(changes) {
    const before = { ...this.system.attributes.hp };
    for ( const [key, value] of Object.entries(changes) ) {
      if ( key.startsWith("flags.dnd5e.appendages.") ) {
        (this.flags.dnd5e.appendages ??= {})[key.split(".").pop()] = value;
      }
      else if ( key.startsWith("flags.dnd5e.") ) this.flags.dnd5e[key.split(".").pop()] = value;
      else if ( key === "system.attributes.death.failure" ) this.system.attributes.death.failure = value;
      else if ( key === "system.attributes.hp.value" ) {
        this.system.attributes.hp.value = value;
        Fields.onUpdateHP.call({ parent: this }, { system: { attributes: { hp: { value } } } },
          { dnd5e: { hp: before } }, "gm");
      }
    }
  }
}
CONFIG.Actor = { documentClass: Actor };
globalThis.fromUuid = async () => ({ name: "A" });

const { registerAppendageHooks } = await import("../module/appendages.mjs");
const { registerRestHooks } = await import("../module/rest-activities.mjs");
registerRestHooks();
registerAppendageHooks({ AttributesFields: Fields });

async function damage(actor, amount, options={}) {
  hooks["dnd5e.preApplyDamage"](actor, amount, {}, options);
  await actor.update({ "system.attributes.hp.value": Math.max(0, actor.system.attributes.hp.value - amount) });
  await hooks["dnd5e.applyDamage"](actor);
  await new Promise(resolve => setTimeout(resolve, 5));
}
const attack = { originatingMessage: { flags: { dnd5e: { activity: { type: "attack" } } }, rolls: [] } };

assert.equal(hitPointPenalty(42, { leftArm: "dismembered", leftLeg: "dismembered" }), 20);
assert.equal(speedMultiplier({ leftLeg: "dismembered" }), 0.5);
assert.equal(speedMultiplier({ leftLeg: "dismembered", rightLeg: "dismembered" }), 0);
assert.equal(blockingLimbs({}, false).length, 2);
assert.equal(blockingLimbs({}, true).length, 4);
assert.equal(dropOutcome({ state: {}, cause: "attack", amount: 80, max: 40 }).reason, "massive");
assert.equal(dropOutcome({ state: {}, cause: "save" }).outcome, "dying");
assert.equal(dropOutcome({ state: { leftArm: "tended" }, cause: "attack", max: 40 }).outcome, "block");
assert.deepEqual(blockingLimbs({ leftArm: "tended" }, false).map(limb => limb.id), ["rightArm"]);
assert.equal(hitPointPenalty(40, { leftArm: "tended" }), 10);
assert.equal(dropOutcome({ state: {}, cause: "other" }).outcome, "dead");
assert.deepEqual(downedDamage({ amount: 5, max: 40, critical: true, failures: 1 }), { dead: true, failures: 3 });

let actor = new Actor();
answers = ["leftArm"];
await damage(actor, 45, attack);
assert.equal(actor.system.attributes.hp.value, 1);
assert.equal(actor.flags.dnd5e.appendages.leftArm, "dismembered");
await damage(actor, 5, attack);
assert.equal(actor.flags.dnd5e.dyingState, "dead");
assert.ok(actor.statuses.has("dead"));

actor = new Actor();
answers = ["decline"];
await damage(actor, 40, attack);
assert.equal(actor.flags.dnd5e.dyingState, "dead");

actor = new Actor();
answers = ["save"];
await damage(actor, 40);
assert.equal(actor.flags.dnd5e.dyingState, "dying");
await damage(actor, 3);
assert.equal(actor.system.attributes.death.failure, 1);
await actor.update({ "system.attributes.hp.value": 5 });
await new Promise(resolve => setTimeout(resolve, 5));
assert.equal(actor.flags.dnd5e.dyingState, null);
assert.ok(!actor.statuses.has("unconscious"));

actor = new Actor();
actor.type = "npc";
actor.flags.dnd5e.appendagesDisabled = true;
await damage(actor, 40, attack);
assert.equal(actor.flags.dnd5e.dyingState, undefined);

const [preRest] = [hooks["dnd5e.preRestCompleted"]];
for ( const [total, forgone] of [[15, false], [5, true]] ) {
  const healer = new Actor();
  Object.assign(healer, { id: "h", isOwner: true, rollSkill: async () => [{ total }] });
  healer.system.skills = { med: { proficient: 1 } };
  healer.flags.dnd5e.appendages = { leftArm: "dismembered" };
  game.actors = [healer];
  globalThis.fromUuid = async () => healer;
  answers = ["0"];
  const config = { type: "long" };
  await healer._rest(config);
  assert.equal(!!config.forgoBenefits, forgone);
  assert.equal(healer.flags.dnd5e.appendages.leftArm, forgone ? "dismembered" : "tended");
  const result = { updateData: { a: 1 }, updateItems: [1], deltas: { hitPoints: 9 } };
  preRest(healer, result, config);
  assert.equal(result.updateItems.length, forgone ? 0 : 1);
}

console.log("appendages: ok");
