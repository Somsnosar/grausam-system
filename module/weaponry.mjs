import { isEnabled } from "./appendages.mjs";
import { FAMILIES, isMaximumDamage, longRange } from "./gear-rules.mjs";

const TORTURED = "tortured";
const pending = new Map();

function localize(key, data) {
  const id = `DND5E.Weaponry.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

function has(item, property) {
  return !!item?.system.properties?.has(property);
}

function wields(actor, property) {
  return actor.itemTypes.weapon.some(item => item.system.equipped && has(item, property));
}

function familyOf(item) {
  return item?.flags.dnd5e?.family ?? "";
}

function tortures(item, rolls) {
  const type = item.flags.dnd5e?.tortureType;
  return has(item, "tor") && (!type || !!rolls?.some(roll => roll.options.type === type));
}

function attackerToken(actor) {
  const { token } = ChatMessage.getSpeaker({ actor });
  return canvas.tokens?.get(token) ?? actor.getActiveTokens()[0] ?? null;
}

function tooWeak(item, mode) {
  const actor = item.actor;
  if ( !has(item, "hvy") || (actor?.type !== "character") ) return false;
  const strength = actor.system.abilities.str?.value ?? 0;
  const { strength: wield=0, oneHandStrength=0 } = item.flags.dnd5e ?? {};
  const needed = mode === "twoHanded" ? wield : Math.max(wield, oneHandStrength);
  return strength < needed;
}

function checkArcing(config, activity, attacker, target) {
  const { value, long } = activity.item.system.range ?? {};
  const distance = canvas.grid.measurePath([attacker.center, target.center]).distance;
  if ( distance <= value ) config.disadvantage = true;
  else if ( long && (distance > longRange(long, attacker.document.elevation, target.document.elevation)) ) {
    ui.notifications.warn(localize("OutOfRange", { name: target.name }));
  }
}

function onPreRollAttack(config) {
  const activity = config.subject;
  const { actor, item } = activity;
  if ( item.type !== "weapon" ) return;
  if ( actor.flags.dnd5e?.familyAdvantage?.[familyOf(item)] ) config.advantage = true;
  if ( has(item, "unc") && config.rolls?.[0] ) {
    config.rolls[0].parts = [...(config.rolls[0].parts ?? []), "1"];
  }
  const [target] = game.user.targets;
  const ranged = activity.attack.type.value === "ranged";
  if ( !has(item, "arc") || !ranged || (game.user.targets.size !== 1) ) return;
  const attacker = attackerToken(actor);
  if ( attacker ) checkArcing(config, activity, attacker, target);
}

function onPostAttackConfiguration(rolls, config) {
  const item = config.subject?.item;
  if ( !item || !tooWeak(item, rolls[0]?.options.attackMode ?? config.attackMode) ) return;
  ui.notifications.warn(localize("TooWeak", { name: item.actor.name, item: item.name }));
  return false;
}

function shieldOf(actorUuid) {
  return fromUuidSync(actorUuid, { strict: false })?.system.attributes?.ac?.shield ?? 0;
}

function onPreCreateMessage(message) {
  const flags = message.flags?.dnd5e;
  if ( (flags?.activity?.type !== "attack") || !flags.targets?.length ) return;
  if ( !has(fromUuidSync(flags.item?.uuid, { strict: false }), "gpc") ) return;
  message.updateSource({
    "flags.dnd5e.targets": flags.targets.map(target => {
      return target.ac === null ? target : { ...target, ac: target.ac - shieldOf(target.uuid) };
    })
  });
}

function onPreRollPiercingShield(config) {
  if ( !has(config.subject.item, "gpc") || !Number.isFinite(config.target) ) return;
  const [target] = game.user.targets;
  if ( target?.actor ) config.target -= target.actor.system.attributes.ac.shield ?? 0;
}

function onPreApplyDamage(actor, amount, updates, options) {
  const message = options.originatingMessage;
  const item = message?.getAssociatedItem?.();
  if ( (amount <= 0) || (item?.type !== "weapon") ) return;
  if ( has(item, "cru") && isMaximumDamage(message.rolls) ) options.wounds = (options.wounds ?? 0) + 1;
  const dropped = (updates["system.attributes.hp.value"] <= 0) && (actor.system.attributes.hp.value > 0);
  if ( dropped && tortures(item, message.rolls) ) {
    updates["system.attributes.hp.value"] = 1;
    options.torture = true;
  }
  pending.set(actor.uuid, {
    attacker: has(item, "sap") ? item.actor : null,
    mercy: dropped && has(item, "mrc")
  });
}

async function onApplyDamage(actor, amount, options) {
  const effects = pending.get(actor.uuid);
  pending.delete(actor.uuid);
  if ( !effects ) return;
  if ( effects.attacker?.isOwner ) await effects.attacker.applyDamage(-1);
  if ( effects.mercy && !isEnabled(actor) ) {
    await actor.toggleStatusEffect("dead", { active: true, overlay: true });
  }
  if ( options.torture ) {
    await actor.setFlag("dnd5e", TORTURED, true);
    await actor.toggleStatusEffect("paralyzed", { active: true });
  }
}

async function onUpdateCombat(combat, changes, options) {
  if ( (game.users.activeGM?.id !== game.user.id) || (options.direction === -1) ) return;
  if ( (changes.turn === undefined) && (changes.round === undefined) ) return;
  const actor = combat.combatant?.actor;
  if ( !actor?.getFlag("dnd5e", TORTURED) ) return;
  await actor.unsetFlag("dnd5e", TORTURED);
  await actor.toggleStatusEffect("paralyzed", { active: false });
}

function patchArmorClass(AttributesFields) {
  const { prepareArmorClass } = AttributesFields;
  AttributesFields.prepareArmorClass = function(rollData) {
    prepareArmorClass.call(this, rollData);
    const actor = this.parent;
    if ( !["character", "npc"].includes(actor.type) ) return;
    this.attributes.ac.value += Number(wields(actor, "def")) - Number(wields(actor, "unc"));
  };
}

function patchSilvered(weaponClass) {
  const { get } = Object.getOwnPropertyDescriptor(weaponClass.prototype, "proficiencyMultiplier");
  Object.defineProperty(weaponClass.prototype, "proficiencyMultiplier", {
    configurable: true,
    get() {
      const actor = this.parent.actor;
      const applies = this.properties.has("sil") && !Number.isFinite(this.proficient) && actor && !actor.system.isNPC;
      if ( !applies ) return get.call(this);
      return Number(!!actor.system.traits?.weaponProf?.value?.has("sil"));
    }
  });
}

function formGroup(label, input) {
  const group = foundry.applications.fields.createFormGroup({ label: localize(label), input });
  group.dataset.dnd5eWeaponry = "";
  return group;
}

function injectWeaponFields(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const { item } = app;
  const tab = root?.querySelector('.tab[data-tab="details"]');
  if ( !tab || (item.type !== "weapon") ) return;
  tab.querySelectorAll("[data-dnd5e-weaponry]").forEach(node => node.remove());
  const { createNumberInput, createSelectInput } = foundry.applications.fields;
  const disabled = !app.isEditable;
  const groups = [formGroup("Family", createSelectInput({
    name: "flags.dnd5e.family",
    value: familyOf(item),
    options: [{ value: "", label: "" }, ...FAMILIES.map(value => ({ value, label: localize(value) }))],
    disabled
  }))];
  if ( has(item, "hvy") ) {
    for ( const [key, label] of [["strength", "Strength"], ["oneHandStrength", "OneHandStrength"]] ) {
      const input = createNumberInput({ name: `flags.dnd5e.${key}`, value: item.flags.dnd5e?.[key], disabled });
      groups.push(formGroup(label, input));
    }
  }
  const type = tab.querySelector('[name="system.type.value"]')?.closest(".form-group");
  if ( type ) type.after(...groups);
  else tab.prepend(...groups);
}

export function registerWeaponryHooks({ AttributesFields, WeaponData }) {
  patchArmorClass(AttributesFields);
  patchSilvered(WeaponData);
  Hooks.on("dnd5e.preRollAttackV2", onPreRollAttack);
  Hooks.on("dnd5e.preRollAttackV2", onPreRollPiercingShield);
  Hooks.on("dnd5e.postAttackRollConfiguration", onPostAttackConfiguration);
  Hooks.on("preCreateChatMessage", onPreCreateMessage);
  Hooks.on("dnd5e.preApplyDamage", onPreApplyDamage);
  Hooks.on("dnd5e.applyDamage", onApplyDamage);
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("renderItemSheet5e", injectWeaponFields);
}
