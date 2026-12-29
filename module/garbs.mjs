import { isWornGarb } from "./durability.mjs";

const PHYSICAL = ["str", "dex"];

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

function impose(config, actor, ability) {
  if ( PHYSICAL.includes(ability) && isEncumberedByGarb(actor) ) config.disadvantage = true;
}

function onPreRollAttack(config) {
  impose(config, config.subject.actor, config.subject.ability);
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

function injectEloquent(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const { item } = app;
  const tab = root?.querySelector('.tab[data-tab="details"]');
  if ( !tab || (item.type !== "equipment") || !(item.system.type.value in CONFIG.DND5E.armorTypes) ) return;
  tab.querySelector("[data-dnd5e-garb]")?.remove();
  const { createFormGroup, createCheckboxInput } = foundry.applications.fields;
  const input = createCheckboxInput({
    name: "flags.dnd5e.eloquent", value: !!item.flags.dnd5e?.eloquent, disabled: !app.isEditable
  });
  const group = createFormGroup({ label: localize("Eloquent"), input });
  group.dataset.dnd5eGarb = "";
  tab.prepend(group);
}

export function registerGarbHooks() {
  Hooks.on("dnd5e.preRollAttackV2", onPreRollAttack);
  for ( const name of ["AbilityCheck", "SavingThrow", "Skill", "ToolCheck"] ) {
    Hooks.on(`dnd5e.preRoll${name}V2`, onPreRollAbility);
  }
  Hooks.on("dnd5e.preUseActivity", onPreUseActivity);
  Hooks.on("renderItemSheet5e", injectEloquent);
}
