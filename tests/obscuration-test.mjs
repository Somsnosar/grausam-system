import assert from "node:assert/strict";
import { BRIGHT, DARK, DIM, extraCover, obscurationBonus, obscurationLevel }
  from "../module/obscuration-rules.mjs";

const at = (light, extra={}) => obscurationLevel({ lighting: { light }, distance: 30, ...extra });

assert.equal(at(BRIGHT), 0);
assert.equal(at(DIM), 1);
assert.equal(at(DARK), 2);
assert.equal(at(DIM, { fog: 2 }), 2);
assert.equal(at(DARK, { senses: { darkvision: 60 } }), 1);
assert.equal(at(DIM, { senses: { darkvision: 60 } }), 1);
assert.equal(at(DARK, { senses: { darkvision: 20 } }), 2);
assert.equal(at(DARK, { lighting: { light: DARK, magical: true }, senses: { darkvision: 60 } }), 2);
assert.equal(at(DARK, { senses: { truesight: 60 } }), 0);
assert.equal(at(DARK, { fog: 1, senses: { truesight: 60 } }), 1);
assert.equal(at(DARK, { fog: 2, senses: { blindsight: 60 } }), 0);
assert.equal(obscurationBonus(2), 5);
assert.equal(extraCover(2, 5), 3);
assert.equal(extraCover(5, 2), 0);

const hooks = {};
const contains = fn => ({ contains: fn });
globalThis.Hooks = { on: (name, fn) => hooks[name] = fn };
globalThis.foundry = { canvas: { sources: { GlobalLightSource: class {} } }, data: {
  fields: { StringField: class {} }, regionBehaviors: { RegionBehaviorType: class {} } } };
globalThis.CONFIG = {
  RegionBehavior: { dataModels: {}, typeIcons: {} },
  DND5E: { statusEffects: { coverHalf: { coverBonus: 2 }, coverThreeQuarters: { coverBonus: 5 } } }
};
const token = (x, extra={}) => ({
  x, y: 0, w: 100, h: 100, center: { x: x + 50, y: 50 }, name: `t${x}`, document: { elevation: 0 }, ...extra
});
const target = token(1000, { actor: { uuid: "b", coverBonus: 0 } });
const attacker = token(0, { actor: { system: { attributes: { senses: { ranges: {} } } } } });
globalThis.ChatMessage = { getSpeakerActor: () => null };
globalThis.game = { dnd5e: {}, user: { targets: new Set([target]) } };
globalThis.canvas = {
  ready: true,
  scene: { tokenVision: true, getFlag: () => undefined, environment: { globalLight: { enabled: false } } },
  environment: { darknessLevel: 1 },
  effects: {
    darknessSources: [],
    lightSources: [{ active: true, x: 1000, y: 50, data: { bright: 10 }, shape: contains(x => x > 1070) }]
  },
  grid: { units: "ft", measurePath: () => ({ distance: 50 }) },
  tokens: { get: () => attacker }
};

const { registerObscurationHooks } = await import("../module/obscuration.mjs");
registerObscurationHooks();

assert.equal(game.dnd5e.obscuration.level(target, attacker), 1);
let update;
hooks.preCreateChatMessage({
  speaker: { token: "a" },
  flags: { dnd5e: { activity: { type: "attack" }, targets: [{ uuid: "b", ac: 15 }] } },
  updateSource: data => update = data
});
assert.equal(update["flags.dnd5e.targets"][0].ac, 17);
assert.equal(update["flags.dnd5e.obscuration"].attacker, 2);

canvas.effects.lightSources = [];
assert.equal(game.dnd5e.obscuration.level(target, attacker), 2);

foundry.utils = { setProperty: (object, path, value) => object[path] = value };
game.messages = new Map([["m", { speaker: { token: "a" } }]]);
const config = {
  ability: "dex", rolls: [{}], subject: { coverBonus: 0, token: { id: "v" } },
  event: { target: { closest: () => ({ dataset: { messageId: "m" } }) } }
};
canvas.tokens.get = id => id === "v" ? target : attacker;
const saveMessage = {};
hooks["dnd5e.preRollSavingThrowV2"](config, {}, saveMessage);
assert.equal(config.rolls[0].data.obscuration, 5);
assert.deepEqual(saveMessage["data.flags.dnd5e.obscuration"], { targets: [{ level: 2 }], attacker: 0 });

console.log("obscuration: ok");
