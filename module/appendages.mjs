import {
  LIMBS, TENDING_DC, blockingLimbs, downedDamage, dropOutcome, hitPointPenalty, speedMultiplier, untendedLimbs
} from "./appendages-rules.mjs";
import { registerRestActivity } from "./rest-activities.mjs";

const QUERY = "dnd5e.appendageBlock";
const TEND_QUERY = "dnd5e.appendageTend";
const HALVED_MOVEMENT = ["walk", "climb", "swim", "burrow"];
const pending = new Map();

export function isEnabled(actor) {
  if ( actor?.type === "character" ) return true;
  return (actor?.type === "npc") && !actor.flags.dnd5e?.appendagesDisabled;
}

export function getAppendages(actor) {
  return { ...actor.flags.dnd5e?.appendages };
}

function dyingState(actor) {
  return actor.flags.dnd5e?.dyingState ?? null;
}

function localize(key, data) {
  const id = `DND5E.Appendage.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

function post(actor, content) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<p>${content}</p>` });
}

export async function setAppendage(actor, limb, condition) {
  await actor.update({ [`flags.dnd5e.appendages.${limb}`]: condition });
  const { effectiveMax } = actor.system.attributes.hp;
  if ( actor.system._source.attributes.hp.value > effectiveMax ) {
    await actor.update({ "system.attributes.hp.value": effectiveMax });
  }
}

export async function die(actor, reason) {
  await actor.update({ "flags.dnd5e.dyingState": "dead", "system.attributes.death.failure": 3 });
  await markDead(actor);
  if ( reason !== "massive" ) await post(actor, localize(`Death.${reason}`, { name: actor.name }));
}

async function markDead(actor) {
  await actor.toggleStatusEffect("unconscious", { active: false });
  await actor.toggleStatusEffect("dead", { active: true, overlay: true });
}

async function startDying(actor) {
  await actor.update({ "flags.dnd5e.dyingState": "dying" });
  await actor.toggleStatusEffect("unconscious", { active: true });
  await post(actor, localize("Dying", { name: actor.name }));
}

async function revive(actor) {
  const state = dyingState(actor);
  if ( !state ) return;
  await actor.update({ "flags.dnd5e.dyingState": null });
  await actor.toggleStatusEffect("unconscious", { active: false });
  if ( state === "dead" ) await actor.toggleStatusEffect("dead", { active: false });
}

function choose(title, content, choices) {
  return foundry.applications.api.DialogV2.wait({
    window: { title },
    content: `<p>${content}</p>`,
    buttons: choices.map(([action, label]) => ({ action, label })),
    rejectClose: false
  });
}

async function promptBlock({ actorUuid, limbs }) {
  const actor = await fromUuid(actorUuid);
  return choose(localize("BlockTitle"), localize("BlockPrompt", { name: actor.name }), [
    ...limbs.map(id => [id, localize(`Block.${id}`)]),
    ["decline", localize("Block.decline")]
  ]);
}

async function askBlock(actor, limbs) {
  const players = game.users.filter(user => user.active && !user.isGM && actor.testUserPermission(user, "OWNER"));
  const user = players.find(player => player.character?.id === actor.id) ?? players[0];
  const data = { actorUuid: actor.uuid, limbs };
  if ( !user || (user.id === game.user.id) ) return promptBlock(data);
  try {
    return await user.query(QUERY, data);
  } catch(error) {
    console.warn(error);
    return promptBlock(data);
  }
}

function askCause(actor) {
  return choose(localize("CauseTitle"), localize("CausePrompt", { name: actor.name }),
    ["attack", "save", "other"].map(cause => [cause, localize(`Cause.${cause}`)]));
}

async function handleDrop(actor, { attack=false, mercy=false, amount=0, max }) {
  if ( mercy ) return die(actor, "mercy");
  const cause = attack ? "attack" : await askCause(actor);
  if ( !cause ) return post(actor, localize("Unresolved", { name: actor.name }));
  const state = getAppendages(actor);
  const { outcome, reason } = dropOutcome({ state, cause, amount, max });
  if ( outcome === "dead" ) return die(actor, reason);
  if ( outcome === "dying" ) return startDying(actor);

  const proficient = ["str", "dex"].some(key => actor.system.abilities[key]?.proficient >= 1);
  const limbs = blockingLimbs(state, proficient).map(limb => limb.id);
  if ( !limbs.length ) return die(actor, "noLimb");
  const limb = await askBlock(actor, limbs);
  if ( limb === "decline" ) return die(actor, "declined");
  if ( !limbs.includes(limb) ) return post(actor, localize("Unresolved", { name: actor.name }));
  await actor.update({ [`flags.dnd5e.appendages.${limb}`]: "dismembered", "system.attributes.hp.value": 1 });
  await post(actor, localize("Dismembered", { name: actor.name, limb: localize(limb) }));
}

async function handleDownedDamage(actor, { amount, max, critical }) {
  const state = dyingState(actor);
  if ( state === "dead" ) return;
  const failures = actor.system.attributes.death.failure;
  const result = downedDamage({ amount, max, critical, failures });
  if ( result.dead ) return die(actor, amount >= max ? "massive" : "failures");
  await actor.update({ "flags.dnd5e.dyingState": "dying", "system.attributes.death.failure": result.failures });
  await post(actor, localize("DownedDamage", { name: actor.name, failures: result.failures }));
}

function onPreApplyDamage(actor, amount, updates, options) {
  if ( !isEnabled(actor) || (amount <= 0) ) return;
  const message = options.originatingMessage;
  pending.set(actor.uuid, {
    amount,
    before: actor.system.attributes.hp.value,
    max: actor.system.attributes.hp.effectiveMax,
    attack: message?.flags?.dnd5e?.activity?.type === "attack",
    mercy: !!message?.getAssociatedItem?.()?.system.properties?.has("mrc"),
    critical: !!message?.rolls?.some(roll => roll.isCritical)
  });
}

function onApplyDamage(actor) {
  const damage = pending.get(actor.uuid);
  pending.delete(actor.uuid);
  if ( damage && (damage.before <= 0) ) return handleDownedDamage(actor, damage);
}

function onHitPointsChanged(actor, changed, options, userId) {
  const value = changed.system?.attributes?.hp?.value;
  const before = options.dnd5e?.hp?.value;
  if ( (userId !== game.userId) || (value === undefined) || (before === undefined) || !isEnabled(actor) ) return;
  if ( value > 0 ) return revive(actor);
  if ( before <= 0 ) return;
  const damage = pending.get(actor.uuid);
  return handleDrop(actor, damage ?? { max: options.dnd5e.hp.effectiveMax });
}

function onRollDeathSave(rolls, details) {
  if ( !isEnabled(details.subject) ) return;
  const state = { DeathSaveSuccess: "stable", DeathSaveFailure: "dead" }[details.chatString?.split(".")[1]];
  if ( state ) details.updates["flags.dnd5e.dyingState"] = state;
}

async function onPostRollDeathSave(rolls, { subject }) {
  if ( !isEnabled(subject) ) return;
  if ( dyingState(subject) === "dead" ) return markDead(subject);
  if ( dyingState(subject) !== "stable" ) return;
  const { total } = await new Roll("1d4").evaluate();
  await post(subject, localize("Stable", { name: subject.name, hours: total }));
}

function tendingOptions(healer) {
  if ( !(healer.system.skills?.med?.proficient >= 1) ) return [];
  const patients = game.actors.filter(actor => (actor.id === healer.id) || actor.hasPlayerOwner);
  if ( !patients.some(actor => actor.id === healer.id) ) patients.push(healer);
  return patients.filter(isEnabled).flatMap(patient => untendedLimbs(getAppendages(patient))
    .map(limb => ({ patient, limb: limb.id })));
}

async function tend({ actorUuid, limb }) {
  const actor = await fromUuid(actorUuid);
  await setAppendage(actor, limb, "tended");
  await post(actor, localize("Tended", { name: actor.name, limb: localize(limb) }));
}

async function requestTending(patient, limb) {
  const data = { actorUuid: patient.uuid, limb };
  if ( patient.isOwner ) return tend(data);
  const gm = game.users.activeGM;
  if ( gm ) return gm.query(TEND_QUERY, data);
  return post(patient, localize("Unresolved", { name: patient.name }));
}

async function tendSelf(healer, limb) {
  const rolls = await healer.rollSkill({ skill: "med", target: TENDING_DC });
  if ( !rolls?.length ) return false;
  if ( rolls[0].total < TENDING_DC ) return true;
  await requestTending(healer, limb);
  return false;
}

async function tendCompanion(patient, limb) {
  await requestTending(patient, limb);
  return true;
}

function tendingActivities(healer) {
  return tendingOptions(healer).map(({ patient, limb }) => ({
    label: localize("TendChoice", { name: patient.name, limb: localize(limb) }),
    run: () => patient.id === healer.id ? tendSelf(healer, limb) : tendCompanion(patient, limb)
  }));
}

function element(tag, properties={}, children=[]) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function limbRow(actor, limb, editable) {
  const select = element("select", { disabled: !editable }, ["intact", "dismembered", "tended"].map(value => {
    return element("option", { value, textContent: localize(value) });
  }));
  select.value = getAppendages(actor)[limb.id] ?? "intact";
  select.style.width = "auto";
  select.addEventListener("change", () => setAppendage(actor, limb.id, select.value));
  const name = element("span", { className: "name roboto-upper", textContent: localize(limb.id) });
  name.style.flex = "1";
  const row = element("li", { className: "flexrow" }, [name, select]);
  row.style.cssText = "align-items: center; padding: .25rem 0; border-top: var(--dnd5e-border-dotted);";
  return row;
}

function toggle(actor, editable) {
  const input = element("input", { type: "checkbox", checked: isEnabled(actor), disabled: !editable });
  input.addEventListener("change", () => actor.update({ "flags.dnd5e.appendagesDisabled": !input.checked }));
  const label = element("label", { className: "flexrow" }, [
    element("span", { textContent: localize("Enabled") }), input
  ]);
  label.style.cssText = "align-items: center; justify-content: flex-end; gap: .5rem; padding: 0 1rem;";
  input.style.flex = "0";
  return label;
}

function appendagesBox(actor, editable) {
  const header = element("h3", {}, [
    element("i", { className: "fas fa-person" }),
    element("span", { className: "roboto-upper", textContent: localize("Title") })
  ]);
  const list = element("ul", {}, isEnabled(actor) ? LIMBS.map(limb => limbRow(actor, limb, editable)) : []);
  list.style.cssText = "list-style: none; margin: 0; padding: 0 1rem .75rem;";
  const children = actor.type === "npc" ? [header, toggle(actor, editable), list] : [header, list];
  const box = element("filigree-box", { className: "appendages" }, children);
  box.style.width = "100%";
  box.dataset.dnd5eAppendages = "";
  // keeps the sheet from treating these controls as its own form inputs
  for ( const type of ["change", "click"] ) box.addEventListener(type, event => event.stopPropagation());
  return box;
}

function injectAppendages(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const { actor } = app;
  if ( !root || !["character", "npc"].includes(actor?.type) ) return;
  root.querySelector("[data-dnd5e-appendages]")?.remove();
  const box = appendagesBox(actor, app.isEditable);
  if ( actor.type === "character" ) root.querySelector('.tab[data-tab="details"] filigree-box.saves')?.after(box);
  else root.querySelector('.tab[data-tab="effects"]')?.append(box);
}

function patchPreparation(AttributesFields) {
  const { prepareHitPoints, prepareMovement, onUpdateHP } = AttributesFields;

  AttributesFields.prepareHitPoints = function(hp, options) {
    prepareHitPoints.call(this, hp, options);
    if ( !isEnabled(this.parent) ) return;
    const penalty = hitPointPenalty(hp.max, getAppendages(this.parent));
    if ( !penalty ) return;
    hp.max = Math.max(0, hp.max - penalty);
    hp.effectiveMax = Math.max(hp.max + (hp.tempmax ?? 0), 0);
    hp.value = Math.min(hp.value, hp.effectiveMax);
    hp.damage = hp.effectiveMax - hp.value;
    hp.pct = Math.clamp(hp.effectiveMax ? (hp.value / hp.effectiveMax) * 100 : 0, 0, 100);
  };

  AttributesFields.prepareMovement = function(rollData) {
    prepareMovement.call(this, rollData);
    if ( !isEnabled(this.parent) ) return;
    const multiplier = speedMultiplier(getAppendages(this.parent));
    if ( multiplier === 1 ) return;
    const { movement } = this.attributes;
    for ( const type of HALVED_MOVEMENT ) {
      if ( movement[type] ) movement[type] *= multiplier;
    }
    movement.speed = movement.walk;
    movement.max = Math.max(0, ...Object.keys(CONFIG.DND5E.movementTypes).map(type => movement[type] ?? 0));
    movement.slowed = true;
  };

  AttributesFields.onUpdateHP = function(changed, options, userId) {
    onUpdateHP.call(this, changed, options, userId);
    onHitPointsChanged(this.parent, changed, options, userId);
  };
}

export function registerAppendageHooks({ AttributesFields }) {
  patchPreparation(AttributesFields);

  const actorClass = CONFIG.Actor.documentClass.prototype;
  const { rollDeathSave } = actorClass;
  actorClass.rollDeathSave = function(...args) {
    if ( isEnabled(this) && ["stable", "dead"].includes(dyingState(this)) ) {
      ui.notifications.warn(localize("NoSave", { name: this.name }));
      return null;
    }
    return rollDeathSave.apply(this, args);
  };

  CONFIG.queries[QUERY] = promptBlock;
  CONFIG.queries[TEND_QUERY] = tend;
  registerRestActivity(tendingActivities);
  game.dnd5e.appendages = { get: getAppendages, set: setAppendage, isEnabled };

  Hooks.on("dnd5e.preApplyDamage", onPreApplyDamage);
  Hooks.on("dnd5e.applyDamage", onApplyDamage);
  Hooks.on("dnd5e.rollDeathSave", onRollDeathSave);
  Hooks.on("dnd5e.postRollDeathSave", onPostRollDeathSave);
  for ( const sheet of ["CharacterActorSheet", "NPCActorSheet"] ) Hooks.on(`render${sheet}`, injectAppendages);
}
