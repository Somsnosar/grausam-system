import { die, isEnabled, setAppendage } from "./appendages.mjs";
import {
  DISEASES, LEPROSY_LIMBS, afflicted, diseaseItemData, hasDisease, isDisease
} from "./diseases-rules.mjs";

const ACTOR_TYPES = ["character", "npc"];
const PACK = "dnd5e.diseases";

function localize(key, data) {
  const id = `DND5E.Disease.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

export function getDiseases(actor) {
  return actor.items.filter(isDisease);
}

function onPreCreateItem(item) {
  const actor = item.parent;
  if ( !actor || !isDisease(item) ) return;
  if ( hasDisease(actor.items, item) ) {
    ui.notifications.warn(localize("Duplicate", { name: actor.name }));
    return false;
  }
  item.updateSource({ "flags.dnd5e.diseaseIdentified": false });
}

function syncCondition(item, userId) {
  const actor = item.parent;
  if ( (userId !== game.userId) || !ACTOR_TYPES.includes(actor?.type) || !isDisease(item) ) return;
  return actor.toggleStatusEffect("diseased", { active: getDiseases(actor).length > 0 });
}

export function canMakeMedicine(actor) {
  return !afflicted(actor.items, "tremors");
}

function maxExhaustion() {
  return CONFIG.DND5E.conditionTypes.exhaustion.levels;
}

async function addTyphoid(item, userId) {
  const actor = item.parent;
  if ( (userId !== game.userId) || !actor || !afflicted([item], "typhoid-fever") ) return;
  const level = actor.system._source.attributes.exhaustion;
  if ( level >= maxExhaustion() ) return;
  await item.setFlag("dnd5e", "diseaseExhaustion", true);
  await actor.update({ "system.attributes.exhaustion": level + 1 });
}

function removeTyphoid(item, userId) {
  const actor = item.parent;
  if ( (userId !== game.userId) || !item.flags.dnd5e?.diseaseExhaustion ) return;
  const level = actor.system._source.attributes.exhaustion;
  return actor.update({ "system.attributes.exhaustion": Math.max(0, level - 1) });
}

function keepTyphoidExhaustion(actor, changes) {
  const level = foundry.utils.getProperty(changes, "system.attributes.exhaustion");
  if ( (level === undefined) || (level >= 1) || !afflicted(actor.items, "typhoid-fever") ) return;
  foundry.utils.setProperty(changes, "system.attributes.exhaustion", 1);
}

function keepExhaustionEffect(effect) {
  const actor = effect.parent;
  if ( (actor?.documentName !== "Actor") || !effect.statuses.has("exhaustion") ) return;
  if ( (actor.system._source.attributes.exhaustion === 1) && afflicted(actor.items, "typhoid-fever") ) return false;
}

async function failDeathSave(actor) {
  const failures = Math.min(3, actor.system.attributes.death.failure + 1);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize("DeathSave", { name: actor.name, failures })}</p>`
  });
  if ( (failures === 3) && isEnabled(actor) ) return die(actor, "failures");
  await actor.update({ "system.attributes.death.failure": failures });
  if ( failures === 3 ) await actor.toggleStatusEffect("dead", { active: true, overlay: true });
}

function needsDeathSave(actor) {
  const { death, hp } = actor.system.attributes;
  const settled = isEnabled(actor) && ["stable", "dead"].includes(actor.flags.dnd5e?.dyingState);
  return !settled && (hp.value <= 0) && (death.failure < 3) && (death.success < 3);
}

function patchDeathSaves() {
  const actorClass = CONFIG.Actor.documentClass.prototype;
  const { rollDeathSave } = actorClass;
  actorClass.rollDeathSave = async function(...args) {
    if ( !afflicted(this.items, "the-morbs") || !needsDeathSave(this) ) return rollDeathSave.apply(this, args);
    await failDeathSave(this);
    return null;
  };
}

async function rollDie(faces) {
  return (await new Roll(`1d${faces}`).evaluate()).total;
}

async function onApplyDamage(actor, amount) {
  if ( (amount <= 0) || !afflicted(actor.items, "leprosy") ) return;
  if ( (await rollDie(12)) !== 1 ) return;
  const limb = LEPROSY_LIMBS[await rollDie(4)];
  if ( isEnabled(actor) ) {
    if ( (actor.flags.dnd5e?.appendages?.[limb] ?? "intact") !== "intact" ) return;
    await setAppendage(actor, limb, "dismembered");
  }
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize("Rot", { name: actor.name, limb: game.i18n.localize(`DND5E.Appendage.${limb}`) })}</p>`
  });
}

function element(tag, properties={}, children=[]) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function nameCell(disease) {
  if ( !game.user.isGM && !disease.flags.dnd5e?.diseaseIdentified ) {
    return element("span", { textContent: localize("Unknown") });
  }
  const link = element("a", { textContent: disease.name });
  link.dataset.uuid = disease.uuid;
  link.dataset.tooltip = '<section class="loading"><i class="fas fa-spinner fa-spin-pulse"></i></section>';
  link.dataset.tooltipDirection = "RIGHT";
  link.addEventListener("click", () => disease.sheet.render({ force: true }));
  return link;
}

function gmCells(disease) {
  const identified = element("input", { type: "checkbox", checked: !!disease.flags.dnd5e?.diseaseIdentified });
  identified.addEventListener("change", () => disease.setFlag("dnd5e", "diseaseIdentified", identified.checked));
  const label = element("label", {}, [identified, localize("Identified")]);

  const remove = element("button", { type: "button", className: "unbutton" }, [
    element("i", { className: "fa-solid fa-trash" })
  ]);
  remove.ariaLabel = localize("Remove");
  remove.addEventListener("click", () => disease.delete());
  return [label, remove];
}

function diseaseRow(disease) {
  const cells = [nameCell(disease), ...(game.user.isGM ? gmCells(disease) : [])];
  return element("tr", {}, cells.map(cell => element("td", {}, [cell])));
}

function injectDiseases(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const actor = app.actor;
  const tab = root?.querySelector('.tab[data-tab="effects"]');
  if ( !tab || !ACTOR_TYPES.includes(actor?.type) ) return;
  tab.querySelector("[data-dnd5e-diseases]")?.remove();

  const header = element("div", { className: "items-header header" }, [
    element("h3", { className: "item-name effect-name", textContent: localize("Title") }),
    element("div", { className: "item-header effect-source" }),
    element("div", { className: "item-header item-controls effect-controls" })
  ]);
  const table = element("table", {}, getDiseases(actor).map(diseaseRow));
  const section = element("section", { className: "items-list" }, [
    element("div", { className: "items-section card" }, [header, table])
  ]);
  section.dataset.dnd5eDiseases = "";
  // keeps the sheet and effects element from treating these controls as their own
  for ( const type of ["change", "click"] ) section.addEventListener(type, event => event.stopPropagation());

  const previous = tab.querySelector("[data-dnd5e-wounds]")
    ?? tab.querySelector(".conditions-list")?.closest(".items-list");
  if ( previous ) previous.after(section);
  else tab.append(section);
}

async function fillCompendium() {
  const pack = game.packs.get(PACK);
  if ( !pack || (game.users.activeGM?.id !== game.user.id) ) return;
  if ( (await pack.getIndex()).size ) return;
  const { locked } = pack;
  if ( locked ) await pack.configure({ locked: false });
  await Item.implementation.createDocuments(DISEASES.map(diseaseItemData), { pack: PACK, keepId: true });
  if ( locked ) await pack.configure({ locked: true });
}

function hideFromFeatures(sheetClass) {
  const assignItemCategories = sheetClass.prototype._assignItemCategories;
  sheetClass.prototype._assignItemCategories = function(item) {
    if ( isDisease(item) ) return new Set();
    return assignItemCategories.call(this, item);
  };
}

export function registerDiseaseHooks({ sheetClasses=[] }={}) {
  for ( const sheetClass of sheetClasses ) hideFromFeatures(sheetClass);
  game.dnd5e.diseases = { get: getDiseases };
  Hooks.on("preCreateItem", onPreCreateItem);
  patchDeathSaves();
  Hooks.on("createItem", (item, options, userId) => {
    syncCondition(item, userId);
    addTyphoid(item, userId);
  });
  Hooks.on("deleteItem", (item, options, userId) => {
    syncCondition(item, userId);
    removeTyphoid(item, userId);
  });
  Hooks.on("preUpdateActor", keepTyphoidExhaustion);
  Hooks.on("preDeleteActiveEffect", keepExhaustionEffect);
  Hooks.on("dnd5e.applyDamage", onApplyDamage);
  for ( const sheet of ["CharacterActorSheet", "NPCActorSheet"] ) Hooks.on(`render${sheet}`, injectDiseases);
  Hooks.once("ready", fillCompendium);
}
