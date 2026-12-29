import { isWornGarb } from "./durability.mjs";
import { fallbackCostFactor, garbSpeed } from "./gear-rules.mjs";
import { convertLength, simplifyBonus } from "./utils.mjs";

const PHYSICAL = ["str", "dex"];
const ACTOR_TYPES = ["character", "npc"];
const FALLBACK_SPEEDS = ["climb", "swim"];
const SPEED_MODES = ["climb", "swim"];

function localize(key, data) {
  const id = `DND5E.Garb.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

export function isUnfamiliar(item) {
  const actor = item.actor;
  if ( !item.system.proficiencyMultiplier ) return true;
  const strength = actor.system.abilities.str?.value ?? 0;
  if ( (item.system.strength ?? 0) > strength ) return true;
  if ( !item.flags.dnd5e?.eloquent ) return false;
  return !actor.system.traits?.armorProf?.value?.has("elo");
}

export function isEncumberedByGarb(actor) {
  if ( actor?.type !== "character" ) return false;
  return actor.itemTypes.equipment.some(item => isWornGarb(item) && isUnfamiliar(item));
}

function wornGarbs(actor) {
  return actor.itemTypes.equipment.filter(isWornGarb);
}

function speedGarbs(actor) {
  return wornGarbs(actor).map(item => ({
    properties: item.system.properties,
    light: item.flags.dnd5e?.light,
    burdensome: item.flags.dnd5e?.burdensome
  }));
}

function toActorUnits(value, units) {
  return convertLength(value, "ft", units, { strict: false });
}

function patchMovement(AttributesFields) {
  const { prepareMovement } = AttributesFields;
  AttributesFields.prepareMovement = function(rollData) {
    prepareMovement.call(this, rollData);
    if ( !ACTOR_TYPES.includes(this.parent.type) ) return;
    const garbs = speedGarbs(this.parent);
    const { movement } = this.attributes;
    const types = Object.keys(CONFIG.DND5E.movementTypes);
    for ( const type of types ) {
      const change = garbSpeed(garbs, type);
      if ( change && movement[type] ) movement[type] = Math.max(0, movement[type] + toActorUnits(change, movement.units));
    }
    movement.speed = movement.walk;
    movement.max = Math.max(0, ...types.map(type => movement[type] ?? 0));
  };
}

function patchMovementCost(TokenDocument5e) {
  const getCostFunction = TokenDocument5e.getMovementActionCostFunction;
  TokenDocument5e.getMovementActionCostFunction = function(type, token, options) {
    const base = getCostFunction.call(this, type, token, options);
    const { actor } = token;
    const movement = actor?.system.attributes?.movement;
    if ( !FALLBACK_SPEEDS.includes(type) || !ACTOR_TYPES.includes(actor?.type) || movement[type] ) return base;
    if ( game.settings.get("dnd5e", "movementAutomation") === "none" ) return base;
    const garbs = speedGarbs(actor);
    const change = garbSpeed(garbs, type) - garbSpeed(garbs, "walk");
    if ( !change || !movement.walk ) return base;
    const factor = fallbackCostFactor(movement.walk, toActorUnits(change, movement.units));
    return (...args) => base(...args) * factor;
  };
}

function patchArmorClass(AttributesFields) {
  const { prepareArmorClass } = AttributesFields;
  AttributesFields.prepareArmorClass = function(rollData) {
    prepareArmorClass.call(this, rollData);
    if ( !ACTOR_TYPES.includes(this.parent.type) ) return;
    const { ac } = this.attributes;
    const blessings = [ac.equippedArmor, ac.equippedShield].map(item => {
      if ( !item?.system.magicAvailable ) return 0;
      return simplifyBonus(item.system.armor.magicalBonus, rollData);
    });
    ac.value -= Math.max(0, Math.min(...blessings));
  };
}

function impose(config, actor, ability) {
  if ( PHYSICAL.includes(ability) && isEncumberedByGarb(actor) ) config.disadvantage = true;
}

function onPreRollAttack(config) {
  const { actor, ability } = config.subject;
  impose(config, actor, ability);
  const dueling = wornGarbs(actor).some(item => item.system.properties.has("due"));
  if ( dueling && config.rolls?.[0] ) config.rolls[0].parts = [...(config.rolls[0].parts ?? []), "1"];
}

function onPreRollAbility(config) {
  impose(config, config.subject, config.ability);
}

function onPreUseActivity(activity) {
  const { actor, item } = activity;
  if ( ((item.type !== "spell") && (activity.type !== "cast")) || !isEncumberedByGarb(actor) ) return;
  ui.notifications.warn(localize("NoCasting", { name: actor.name }));
  return false;
}

function eloquentGroup(item, disabled) {
  const { createFormGroup, createCheckboxInput } = foundry.applications.fields;
  const input = createCheckboxInput({ name: "flags.dnd5e.eloquent", value: !!item.flags.dnd5e?.eloquent, disabled });
  return createFormGroup({ label: localize("Eloquent"), input });
}

function speedGroups(item, key, label, disabled) {
  const { createFormGroup, createNumberInput, createSelectInput } = foundry.applications.fields;
  const speed = item.flags.dnd5e?.[key];
  const value = createNumberInput({ name: `flags.dnd5e.${key}.value`, value: speed?.value, min: 0, disabled });
  const mode = createSelectInput({
    name: `flags.dnd5e.${key}.mode`,
    value: speed?.mode ?? "",
    options: [
      { value: "", label: localize("AllSpeeds") },
      ...SPEED_MODES.map(type => ({ value: type, label: CONFIG.DND5E.movementTypes[type].label }))
    ],
    disabled
  });
  return [
    createFormGroup({ label: localize(label), input: value }),
    createFormGroup({ label: localize("SpeedMode"), input: mode })
  ];
}

function injectGarbFields(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const { item } = app;
  const tab = root?.querySelector('.tab[data-tab="details"]');
  if ( !tab || (item.type !== "equipment") ) return;
  const armor = item.system.type.value in CONFIG.DND5E.armorTypes;
  if ( !armor && !["clothing", "eloquent"].includes(item.system.type.value) ) return;
  tab.querySelectorAll("[data-dnd5e-garb]").forEach(node => node.remove());
  const disabled = !app.isEditable;
  const groups = armor ? [eloquentGroup(item, disabled)] : [];
  if ( item.system.properties.has("lit") ) groups.push(...speedGroups(item, "light", "LightSpeed", disabled));
  if ( item.system.properties.has("bur") ) {
    groups.push(...speedGroups(item, "burdensome", "BurdensomeSpeed", disabled));
  }
  for ( const group of groups ) group.dataset.dnd5eGarb = "";
  tab.prepend(...groups);
}

export function registerGarbHooks({ AttributesFields, TokenDocument5e }) {
  patchArmorClass(AttributesFields);
  patchMovement(AttributesFields);
  patchMovementCost(TokenDocument5e);
  Hooks.on("dnd5e.preRollAttackV2", onPreRollAttack);
  for ( const name of ["AbilityCheck", "SavingThrow", "Skill", "ToolCheck"] ) {
    Hooks.on(`dnd5e.preRoll${name}V2`, onPreRollAbility);
  }
  Hooks.on("dnd5e.preUseActivity", onPreUseActivity);
  Hooks.on("renderItemSheet5e", injectGarbFields);
}
