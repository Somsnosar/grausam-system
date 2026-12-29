import {
  CONDITION_JOURNAL_ID, CONDITION_PAGES, attackModifiers, conditionJournalData, derivedConditions, failsSave,
  forcesCritical, isLockedByBroken
} from "./conditions-rules.mjs";
import { reachDistance } from "./positioning-rules.mjs";
import { staticID } from "./utils.mjs";

const ACTOR_TYPES = ["character", "npc"];
const STUN_FLAG = "skinnedStun";
const PACK = "dnd5e.conditions";

function localize(key, data) {
  const id = `DND5E.Condition.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

function post(actor, content) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${content}</p>` });
}

export function statusesOf(actor) {
  const immune = actor?.system.traits?.ci?.value;
  return new Set([...(actor?.statuses ?? [])].filter(status => !immune?.has(status)));
}

function attackerToken(actor) {
  const { token } = ChatMessage.getSpeaker({ actor });
  return canvas.tokens?.get(token) ?? actor.getActiveTokens()[0] ?? null;
}

function distanceBetween(a, b) {
  if ( !a || !b ) return Infinity;
  return reachDistance(a, b, canvas.grid.size, canvas.grid.distance);
}

function seesInvisible(actor, distance) {
  const ranges = actor?.system.attributes?.senses?.ranges ?? {};
  return ["blindsight", "truesight"].some(sense => (Number(ranges[sense]) || 0) >= distance);
}

function engagement(actor) {
  const [target] = game.user.targets;
  if ( (game.user.targets.size !== 1) || !target.actor ) return { target: null, distance: Infinity };
  return { target: target.actor, distance: distanceBetween(attackerToken(actor), target) };
}

function onPreRollAttack(config) {
  const { actor } = config.subject;
  const { target, distance } = engagement(actor);
  const { advantage, disadvantage } = attackModifiers({
    attacker: statusesOf(actor),
    target: statusesOf(target),
    adjacent: distance <= 5,
    attackerSeen: seesInvisible(target, distance),
    targetSeen: seesInvisible(actor, distance)
  });
  if ( advantage ) config.advantage = true;
  if ( disadvantage ) config.disadvantage = true;
}

function onPreRollDamage(config) {
  const actor = config.subject?.actor;
  if ( !actor || (config.subject.type !== "attack") ) return;
  const { target, distance } = engagement(actor);
  if ( forcesCritical(statusesOf(target), distance <= 5) ) config.isCritical = true;
}

function onPreRollSave(config) {
  const actor = config.subject;
  if ( !failsSave(statusesOf(actor), config.ability) ) return;
  const ability = CONFIG.DND5E.abilities[config.ability]?.label;
  post(actor, localize("AutoFail", { name: actor.name, ability }));
  return false;
}

function onPreUseActivity(activity) {
  const { actor, item } = activity;
  if ( !statusesOf(actor).has("broken") ) return;
  const locked = isLockedByBroken({
    type: item.type, featureType: item.system.type?.value, activityType: activity.type
  });
  if ( !locked ) return;
  ui.notifications.warn(localize("Broken", { name: actor.name }));
  return false;
}

async function syncDerived(actor) {
  if ( !ACTOR_TYPES.includes(actor.type) ) return;
  const { exhaustion, insanity } = actor.system._source.attributes;
  const wanted = derivedConditions({ exhaustion, insanity, wounds: actor.flags.dnd5e?.wounds });
  for ( const [status, active] of Object.entries(wanted) ) {
    if ( actor.statuses.has(status) !== active ) await actor.toggleStatusEffect(status, { active });
  }
}

function onUpdateActor(actor, changes, options, userId) {
  if ( userId !== game.userId ) return;
  const attributes = changes.system?.attributes;
  const fatigued = (attributes?.exhaustion !== undefined) || (attributes?.insanity !== undefined);
  if ( fatigued || (changes.flags?.dnd5e?.wounds !== undefined) ) return syncDerived(actor);
}

async function spendHitDie(actor) {
  if ( actor.type === "npc" ) {
    const { value, spent, denomination } = actor.system.attributes.hd;
    if ( !(value > 0) ) return null;
    await actor.update({ "system.attributes.hd.spent": spent + 1 });
    return `d${denomination}`;
  }
  const size = item => Number(item.system.hd.denomination.slice(1));
  const [largest] = actor.items.filter(item => (item.type === "class") && (item.system.hd.value > 0))
    .sort((a, b) => size(b) - size(a));
  if ( !largest ) return null;
  await largest.update({ "system.hd.spent": largest.system.hd.spent + 1 });
  return largest.system.hd.denomination;
}

async function onTurnStart(actor) {
  if ( actor.getFlag("dnd5e", STUN_FLAG) ) {
    await actor.unsetFlag("dnd5e", STUN_FLAG);
    await actor.toggleStatusEffect("stunned", { active: false });
  }
  if ( !statusesOf(actor).has("skinned") || (actor.system.attributes.hp.value <= 0) ) return;
  const denomination = await spendHitDie(actor);
  if ( !denomination ) {
    await actor.setFlag("dnd5e", STUN_FLAG, true);
    await actor.toggleStatusEffect("stunned", { active: true });
    return post(actor, localize("SkinnedStun", { name: actor.name }));
  }
  const roll = await new Roll(`1${denomination}`).evaluate();
  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }), flavor: localize("SkinnedDamage", { name: actor.name })
  });
  await actor.applyDamage([{ value: roll.total, type: "slashing" }]);
}

function onUpdateCombat(combat, changes, options) {
  if ( (game.users.activeGM?.id !== game.user.id) || (options.direction === -1) ) return;
  if ( (changes.turn === undefined) && (changes.round === undefined) ) return;
  const actor = combat.started ? combat.combatant?.actor : null;
  if ( actor && ACTOR_TYPES.includes(actor.type) ) return onTurnStart(actor);
}

function isBrokenFeature(effect) {
  const item = effect.parent;
  if ( (item?.documentName !== "Item") || (item.type !== "feat") ) return false;
  if ( !["class", "race"].includes(item.system.type?.value) ) return false;
  return !!item.parent?.effects?.some(e => !e.disabled && e.statuses.has("broken"));
}

function suppressBrokenFeatures() {
  const effectClass = CONFIG.ActiveEffect.documentClass.prototype;
  const { get } = Object.getOwnPropertyDescriptor(effectClass, "isSuppressed");
  Object.defineProperty(effectClass, "isSuppressed", {
    configurable: true,
    get() {
      return get.call(this) || isBrokenFeature(this);
    }
  });
}

async function syncWorld() {
  if ( game.users.activeGM?.id !== game.user.id ) return;
  for ( const actor of game.actors ) {
    await syncDerived(actor);
    await refreshDescriptions(actor);
  }
}

function applyDescriptions() {
  for ( const { status, text } of CONDITION_PAGES ) {
    const effect = Object.values(CONFIG.statusEffects).find(e => e.id === status);
    if ( effect ) effect.description = text.content;
  }
}

async function refreshDescriptions(actor) {
  const updates = CONDITION_PAGES.flatMap(({ status, text }) => {
    const effect = actor.effects.get(staticID(`dnd5e${status}`));
    if ( !effect || (effect.description === text.content) ) return [];
    return { _id: effect.id, description: text.content };
  });
  if ( updates.length ) await actor.updateEmbeddedDocuments("ActiveEffect", updates);
}

async function fillCompendium() {
  const pack = game.packs.get(PACK);
  if ( !pack || (game.users.activeGM?.id !== game.user.id) ) return;
  if ( (await pack.getIndex()).size ) return;
  const { locked } = pack;
  if ( locked ) await pack.configure({ locked: false });
  await JournalEntry.implementation.createDocuments([conditionJournalData()], { pack: PACK, keepId: true });
  if ( locked ) await pack.configure({ locked: true });
}

async function linkReferences() {
  await fillCompendium();
  for ( const { status, _id } of CONDITION_PAGES ) {
    const uuid = `Compendium.${PACK}.JournalEntry.${CONDITION_JOURNAL_ID}.JournalEntryPage.${_id}`;
    if ( await fromUuid(uuid) ) CONFIG.DND5E.conditionTypes[status].reference = uuid;
    else console.warn(`dnd5e | Missing condition page for ${status}`);
  }
}

function injectTooltips(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  for ( const { status, text } of CONDITION_PAGES ) {
    const condition = root?.querySelector(`.condition[data-condition-id="${status}"]`);
    if ( !condition ) continue;
    const name = game.i18n.localize(CONFIG.DND5E.conditionTypes[status].name);
    condition.classList.remove("content-link");
    delete condition.dataset.uuid;
    condition.dataset.tooltip = `<section class="content"><section class="header"><h2>${name}</h2></section>`
      + `<section class="description">${text.content}</section></section>`;
    condition.dataset.tooltipClass = "dnd5e2 dnd5e-tooltip rule-tooltip themed theme-light";
  }
}

function applyConditionEffects() {
  const { conditionEffects } = CONFIG.DND5E;
  for ( const status of ["stunned", "surprised"] ) conditionEffects.noMovement.add(status);
  conditionEffects.initiativeDisadvantage.add("surprised");
  conditionEffects.abilityCheckDisadvantage.add("frightened");
}

export function registerConditionHooks() {
  suppressBrokenFeatures();
  Hooks.once("setup", applyConditionEffects);
  Hooks.once("setup", applyDescriptions);
  Hooks.once("ready", linkReferences);
  Hooks.once("ready", syncWorld);
  Hooks.on("dnd5e.preRollAttackV2", onPreRollAttack);
  Hooks.on("dnd5e.preRollDamageV2", onPreRollDamage);
  Hooks.on("dnd5e.preRollSavingThrowV2", onPreRollSave);
  Hooks.on("dnd5e.preUseActivity", onPreUseActivity);
  Hooks.on("updateActor", onUpdateActor);
  Hooks.on("updateCombat", onUpdateCombat);
  for ( const sheet of ["CharacterActorSheet", "NPCActorSheet"] ) Hooks.on(`render${sheet}`, injectTooltips);
}
