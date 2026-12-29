import assert from "node:assert/strict";
import {
  INSANITY_EFFECT_ID, applyFatiguePenalties, fatiguePips, fatigueSpeedPenalty, syncInsanityEffect
} from "../module/fatigues.mjs";

const data = (exhaustion, insanity, immune=[]) => ({
  traits: { ci: { value: new Set(immune) } },
  attributes: { exhaustion, insanity, prof: 3 },
  abilities: Object.fromEntries(["str", "dex", "con", "int", "wis", "cha", "ins"].map(k => [k, { value: 10 }]))
});

let actor = data(2, 5);
applyFatiguePenalties(actor);
assert.deepEqual(Object.values(actor.abilities).map(a => a.value), [6, 6, 10, 0, 0, 0, 10]);
assert.equal(actor.attributes.prof, 1);
assert.equal(fatigueSpeedPenalty(actor), 10);

actor = data(6, undefined);
applyFatiguePenalties(actor);
assert.equal(actor.abilities.str.value, 0);
assert.equal(actor.attributes.prof, 3);
assert.equal(fatigueSpeedPenalty(data(3, 0, ["exhaustion"])), 0);

globalThis.game = { i18n: { localize: k => k } };
const pips = fatiguePips({ system: { attributes: { exhaustion: 4, insanity: 0 } } });
assert.deepEqual(pips.exhaustion.map(row => row.map(p => p.filled)), [[true, true, true], [true, false]]);
assert.deepEqual(pips.insanity.map(row => row.length), [3, 2]);
const effects = new Map();
globalThis.CONFIG = { DND5E: { conditionTypes: { insanity: { img: "insanity.svg" } } } };
globalThis.ActiveEffect = { implementation: {
  fromStatusEffect: async () => ({ updateSource(data) { Object.assign(this, data); } }),
  create: async effect => effects.set(INSANITY_EFFECT_ID, Object.assign(effect, {
    update(data) { Object.assign(this, data); },
    delete() { effects.delete(INSANITY_EFFECT_ID); }
  }))
} };
const subject = { effects, system: { _source: { attributes: { insanity: 2 } } } };
await syncInsanityEffect(subject);
assert.equal(effects.get(INSANITY_EFFECT_ID).img, "insanity-2.svg");
subject.system._source.attributes.insanity = 4;
await syncInsanityEffect(subject);
assert.equal(effects.get(INSANITY_EFFECT_ID).img, "insanity-4.svg");
subject.system._source.attributes.insanity = 0;
await syncInsanityEffect(subject);
assert.equal(effects.size, 0);
console.log("fatigues: ok");
