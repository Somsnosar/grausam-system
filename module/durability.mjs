import { DURABILITY, armorReduction, fumbleWeapon, penaltyFor, wearGarb } from "./gear-rules.mjs";

const ACTOR_TYPES = ["character", "npc"];
const pending = new Map();

function localize(key, data) {
  const id = `DND5E.Durability.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

export function durabilityOf(item) {
  return item.flags.dnd5e?.durability ?? "intact";
}

export function isWornGarb(item) {
  if ( (item.type !== "equipment") || !item.system.equipped ) return false;
  const type = item.system.type.value;
  if ( type === "natural" ) return false;
  return (type in CONFIG.DND5E.armorTypes) || ["clothing", "eloquent"].includes(type);
}

function isWeapon(item) {
  return (item?.type === "weapon") && (item.system.type.value !== "natural");
}

async function announce(item, state) {
  const speaker = ChatMessage.getSpeaker({ actor: item.actor });
  const data = { name: item.actor.name, item: item.name };
  await ChatMessage.create({ speaker, content: `<p>${localize(`Becomes.${state}`, data)}</p>` });
  if ( state !== "broken" ) return;
  await ChatMessage.create({
    speaker, content: `<p>${localize("Curse", data)}</p>`, whisper: ChatMessage.getWhisperRecipients("GM")
  });
}

export async function setDurability(item, state, strain=0) {
  const previous = durabilityOf(item);
  const updates = { "flags.dnd5e.durability": state, "flags.dnd5e.strain": strain };
  if ( state === "shattered" ) updates["system.equipped"] = false;
  await item.update(updates);
  if ( item.actor && (state !== previous) ) await announce(item, state);
}

function onRollAttack(rolls, { subject }={}) {
  const item = subject?.item;
  if ( !rolls[0]?.isFumble || !isWeapon(item) || !item.actor || !item.isOwner ) return;
  const state = durabilityOf(item);
  const result = fumbleWeapon({
    state,
    strain: item.flags.dnd5e?.strain ?? 0,
    fragile: item.system.properties.has("frg"),
    sturdy: item.system.properties.has("stu")
  });
  return setDurability(item, result.state, result.strain);
}

function blockShattered(item) {
  if ( !item || (durabilityOf(item) !== "shattered") ) return false;
  ui.notifications.warn(localize("Unusable", { item: item.name }));
  return true;
}

function onPreUseActivity(activity) {
  if ( blockShattered(activity.item) ) return false;
}

function onPreRollAttack(config) {
  if ( blockShattered(config.subject.item) ) return false;
}

function onPreRollDamage(config) {
  const item = config.subject?.item;
  if ( !isWeapon(item) || (config.subject.type !== "attack") ) return;
  const state = durabilityOf(item);
  const penalty = penaltyFor(state);
  const roll = config.rolls?.[0];
  if ( !penalty || !roll ) return;
  roll.parts = [...(roll.parts ?? []), `-${penalty}`];
  if ( (state === "broken") && (roll.data?.mod > 0) ) roll.data = { ...roll.data, mod: 0 };
}

function onPreApplyDamage(actor, amount, updates, options) {
  const message = options.originatingMessage;
  if ( (amount <= 0) || !message?.rolls?.some(roll => roll.isCritical) ) return;
  const stages = message.getAssociatedItem?.()?.system.properties?.has("hvy") ? 2 : 1;
  pending.set(actor.uuid, stages);
}

async function onApplyDamage(actor) {
  const stages = pending.get(actor.uuid);
  pending.delete(actor.uuid);
  if ( !stages || !ACTOR_TYPES.includes(actor.type) ) return;
  for ( const item of actor.items.filter(isWornGarb) ) {
    const result = wearGarb({
      state: durabilityOf(item),
      strain: item.flags.dnd5e?.strain ?? 0,
      sturdy: item.system.properties.has("stu"),
      stages
    });
    await setDurability(item, result.state, result.strain);
  }
}

function onPreUpdateItem(item, changes) {
  if ( (durabilityOf(item) !== "shattered") || !foundry.utils.getProperty(changes, "system.equipped") ) return;
  if ( foundry.utils.getProperty(changes, "flags.dnd5e.durability") ) return;
  ui.notifications.warn(localize("Unusable", { item: item.name }));
  return false;
}

function reduceArmorClass(data) {
  const { ac } = data.attributes;
  const { equippedArmor, equippedShield } = ac;
  const worn = data.parent.itemTypes.equipment.filter(isWornGarb);
  for ( const item of worn ) {
    const state = durabilityOf(item);
    if ( item === equippedShield ) {
      const lost = armorReduction({ state, shield: ac.shield, isShield: true });
      ac.shield -= lost;
      ac.value -= lost;
    } else {
      const armor = item === equippedArmor ? ac.armor : item.system.armor?.value;
      const dex = item === equippedArmor ? ac.dex : 0;
      ac.value -= armorReduction({ state, armor, dex });
    }
  }
}

function patchArmorClass(AttributesFields) {
  const { prepareArmorClass } = AttributesFields;
  AttributesFields.prepareArmorClass = function(rollData) {
    prepareArmorClass.call(this, rollData);
    if ( ACTOR_TYPES.includes(this.parent.type) ) reduceArmorClass(this);
  };
}

function injectDurability(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const { item } = app;
  const subtitles = root?.querySelector(".sheet-header .subtitles");
  if ( !subtitles || !["weapon", "equipment"].includes(item.type) ) return;
  subtitles.querySelector("[data-dnd5e-durability]")?.remove();
  const state = durabilityOf(item);
  const entry = document.createElement("li");
  entry.className = "item-rarity";
  entry.dataset.dnd5eDurability = "";
  if ( app.isEditable ) entry.append(foundry.applications.fields.createSelectInput({
    name: "flags.dnd5e.durability",
    value: state,
    options: DURABILITY.map(value => ({ value, label: localize(value) })),
    disabled: (state === "shattered") && !game.user.isGM
  }));
  else entry.append(Object.assign(document.createElement("span"), { textContent: localize(state) }));
  const rarity = subtitles.querySelector(".item-rarity");
  if ( rarity ) rarity.after(entry);
  else subtitles.append(entry);
}

function labelRows(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  for ( const item of app.actor.items ) {
    const state = durabilityOf(item);
    if ( state === "intact" ) continue;
    for ( const title of root?.querySelectorAll(`[data-item-id="${item.id}"] .item-name .title`) ?? [] ) {
      title.textContent = `${item.name} (${localize(state)})`;
    }
  }
}

export function registerDurabilityHooks({ AttributesFields }) {
  patchArmorClass(AttributesFields);
  Hooks.on("dnd5e.rollAttackV2", onRollAttack);
  Hooks.on("dnd5e.preUseActivity", onPreUseActivity);
  Hooks.on("dnd5e.preRollAttackV2", onPreRollAttack);
  Hooks.on("dnd5e.preRollDamageV2", onPreRollDamage);
  Hooks.on("dnd5e.preApplyDamage", onPreApplyDamage);
  Hooks.on("dnd5e.applyDamage", onApplyDamage);
  Hooks.on("preUpdateItem", onPreUpdateItem);
  Hooks.on("renderItemSheet5e", injectDurability);
  for ( const sheet of ["CharacterActorSheet", "NPCActorSheet"] ) Hooks.on(`render${sheet}`, labelRows);
}
