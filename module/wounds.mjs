import {
  INFECTIONS, countWounds, createWound, hasInfection, isWoundingDamage, restWounds, totalPenalty, treatmentDC,
  updateWound
} from "./wounds-rules.mjs";

const ACTOR_TYPES = ["character", "npc"];

export function getWounds(actor) {
  return foundry.utils.deepClone(actor.flags.dnd5e?.wounds ?? []);
}

function penaltyBonus(actor) {
  return Number(actor.flags.dnd5e?.woundPenaltyBonus) || 0;
}

function woundPenalty(actor, wounds=getWounds(actor)) {
  return totalPenalty(wounds, penaltyBonus(actor));
}

async function syncInfectionEffects(actor) {
  const wounds = getWounds(actor);
  const existing = actor.effects.filter(effect => effect.flags.dnd5e?.infection);
  const stale = existing.filter(effect => !hasInfection(wounds, effect.flags.dnd5e.infection));
  const missing = INFECTIONS.filter(({ id, status }) => status && hasInfection(wounds, id)
    && !existing.some(effect => effect.flags.dnd5e.infection === id));
  if ( stale.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", stale.map(effect => effect.id));
  if ( missing.length ) await actor.createEmbeddedDocuments("ActiveEffect", missing.map(({ id, status }) => ({
    name: game.i18n.localize(`DND5E.Wound.Infection.${id}.Name`),
    img: CONFIG.DND5E.conditionTypes[status].img,
    statuses: [status],
    flags: { dnd5e: { infection: id } }
  })));
}

async function setWounds(actor, wounds) {
  const hp = actor.system.attributes.hp;
  const max = Math.max(0, hp.effectiveMax + woundPenalty(actor) - woundPenalty(actor, wounds));
  const updates = { "flags.dnd5e.wounds": wounds };
  if ( actor.system._source.attributes.hp.value > max ) updates["system.attributes.hp.value"] = max;
  await actor.update(updates);
  await syncInfectionEffects(actor);
}

export async function addWounds(actor, { count=1, source="", infection=null }={}) {
  if ( !ACTOR_TYPES.includes(actor.type) ) return [];
  const added = Array.from({ length: count }, () => createWound(foundry.utils.randomID(), { source, infection }))
    .filter(wound => Hooks.call("dnd5e.preAddWound", actor, wound) !== false);
  if ( !added.length ) return added;
  await setWounds(actor, [...getWounds(actor), ...added]);
  for ( const wound of added ) Hooks.callAll("dnd5e.addWound", actor, wound);
  return added;
}

export async function changeWound(actor, id, changes) {
  await setWounds(actor, updateWound(getWounds(actor), id, changes));
  Hooks.callAll("dnd5e.changeWound", actor, id, changes);
}

export async function removeWound(actor, id) {
  await setWounds(actor, getWounds(actor).filter(wound => wound.id !== id));
}

async function onApplyDamage(actor, amount, options) {
  if ( !ACTOR_TYPES.includes(actor.type) ) return;
  const wounds = getWounds(actor);
  const fraction = Number(actor.flags.dnd5e?.woundThreshold) || 0.5;
  const wounding = isWoundingDamage(amount, actor.system.attributes.hp.effectiveMax, fraction)
    || ((amount > 0) && hasInfection(wounds, "meatBloom"));
  const count = (wounding ? 1 : 0) + (options.wounds ?? 0);
  if ( count ) await addWounds(actor, { count, source: game.i18n.localize("DND5E.Wound.Damage") });
}

async function rollTotal(formula) {
  return (await new Roll(formula).evaluate()).total;
}

async function onRestCompleted(actor, result, config) {
  const before = getWounds(actor);
  if ( !before.length ) return;
  const longRest = (result.type === "long") && !config?.forgoBenefits;
  const { wounds, results } = await restWounds(before, { longRest, roll: rollTotal });
  await setWounds(actor, wounds);
  const restored = woundPenalty(actor, before) - woundPenalty(actor, wounds);
  const { hp } = actor.system.attributes;
  if ( longRest && (restored > 0) ) {
    await actor.update({ "system.attributes.hp.value": Math.min(hp.effectiveMax, hp.value + restored) });
  }
  if ( !results.length ) return;
  const content = results.map(({ check, infection }) => {
    const outcome = infection ? `DND5E.Wound.Infection.${infection}.Name` : "DND5E.Wound.Clean";
    return `<p>${game.i18n.localize("DND5E.Wound.Check")} ${check}: <strong>${game.i18n.localize(outcome)}</strong></p>`;
  }).join("");
  await ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content });
}

function element(tag, properties={}, children=[]) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

function select(options, value, onChange, disabled) {
  const node = element("select", { disabled }, options.map(([id, label]) => {
    return element("option", { value: id, textContent: game.i18n.localize(label) });
  }));
  node.value = value;
  node.addEventListener("change", () => onChange(node.value));
  return node;
}

function woundRow(actor, wound, editable) {
  const treatments = [["untreated", "DND5E.Wound.Untreated"], ["treated", "DND5E.Wound.Treated"]];
  if ( wound.treatment === "mended" ) treatments.push(["mended", "DND5E.Wound.Mended"]);
  const infections = [["", "DND5E.Wound.NoInfection"], ...INFECTIONS.filter(i => !i.instant)
    .map(({ id }) => [id, `DND5E.Wound.Infection.${id}.Name`])];

  const treatment = select(treatments, wound.treatment, value => {
    changeWound(actor, wound.id, { treatment: value });
  }, !editable || (wound.treatment === "mended"));
  const infection = select(infections, wound.infection ?? "", value => {
    changeWound(actor, wound.id, { infection: value || null });
  }, !editable);
  if ( wound.infection ) {
    infection.dataset.tooltip = game.i18n.localize(`DND5E.Wound.Infection.${wound.infection}.Effect`);
  }

  const remove = element("button", { type: "button", disabled: !editable, className: "unbutton" }, [
    element("i", { className: "fa-solid fa-trash" })
  ]);
  remove.ariaLabel = game.i18n.localize("DND5E.Wound.Remove");
  remove.addEventListener("click", () => removeWound(actor, wound.id));

  const source = wound.source || game.i18n.localize("DND5E.Wound.Label");
  return element("tr", {}, [source, treatment, infection, remove].map(cell => element("td", {}, [cell])));
}

function injectWounds(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const actor = app.actor;
  const tab = root?.querySelector('.tab[data-tab="effects"]');
  if ( !tab || !ACTOR_TYPES.includes(actor?.type) ) return;
  tab.querySelector("[data-dnd5e-wounds]")?.remove();

  const wounds = getWounds(actor);
  const title = game.i18n.localize("DND5E.Wound.Title");
  const dc = `${game.i18n.localize("DND5E.Wound.TreatmentDC")} ${treatmentDC(wounds)}`;
  const header = element("div", { className: "items-header header" }, [
    element("h3", { className: "item-name effect-name", textContent: title }),
    element("div", { className: "item-header effect-source", textContent: countWounds(wounds).untreated ? dc : "" }),
    element("div", { className: "item-header item-controls effect-controls" })
  ]);
  const table = element("table", {}, wounds.map(wound => woundRow(actor, wound, app.isEditable)));
  const section = element("section", { className: "items-list" }, [
    element("div", { className: "items-section card" }, [header, table])
  ]);
  section.dataset.dnd5eWounds = "";
  // keeps the sheet and effects element from treating these controls as their own
  for ( const type of ["change", "click"] ) section.addEventListener(type, event => event.stopPropagation());

  const conditions = tab.querySelector(".conditions-list")?.closest(".items-list");
  if ( conditions ) conditions.after(section);
  else tab.append(section);
}

export function createChooserClass(Dialog5e, types) {
  return class CreateChooserDialog extends Dialog5e {
    static PARTS = {
      ...Dialog5e.PARTS,
      content: { template: "systems/dnd5e/templates/apps/document-create.hbs" }
    };

    async _prepareContentContext(context) {
      context.hasTypes = true;
      context.types = types();
      return context;
    }
  };
}

export function chooseDocument(sheet, DialogClass) {
  return new Promise(resolve => {
    let choice = null;
    const label = game.i18n.localize("CONTROLS.CommonCreate");
    const dialog = new DialogClass({
      classes: ["create-document"],
      position: { width: 350 },
      window: { title: label },
      buttons: [{ action: "ok", label, icon: "fa-solid fa-check", default: true }],
      form: {
        handler: async (event, form, formData) => {
          if ( !form.checkValidity() ) return;
          choice = formData.object;
          await dialog.close();
        }
      }
    });
    dialog.addEventListener("close", () => resolve(choice), { once: true });
    sheet._renderChild(dialog);
  });
}

function effectChoices() {
  return [
    { type: "effect", label: game.i18n.localize("DOCUMENT.ActiveEffect"), icon: "icons/svg/aura.svg" },
    {
      type: "wound", label: game.i18n.localize("DND5E.Wound.Label"),
      icon: "systems/dnd5e/icons/svg/statuses/bleeding.svg"
    }
  ];
}

function addWoundChoice(sheetClass, DialogClass) {
  const addDocument = sheetClass.prototype._addDocument;
  sheetClass.prototype._addDocument = async function(event, target) {
    if ( this.tabGroups.primary !== "effects" ) return addDocument.call(this, event, target);
    const choice = await chooseDocument(this, DialogClass);
    const name = choice?.name?.trim();
    if ( choice?.type === "wound" ) return addWounds(this.actor, { source: name });
    if ( choice?.type === "effect" ) return ActiveEffect.implementation.create({
      name: name || game.i18n.localize("DND5E.EffectNew"),
      icon: "icons/svg/aura.svg"
    }, { parent: this.actor, renderSheet: true });
  };
}

export function registerWoundHooks({ AttributesFields, Dialog5e, sheetClasses=[] }) {
  const DialogClass = createChooserClass(Dialog5e, effectChoices);
  for ( const sheetClass of sheetClasses ) addWoundChoice(sheetClass, DialogClass);
  const prepareHitPoints = AttributesFields.prepareHitPoints;
  AttributesFields.prepareHitPoints = function(hp, options) {
    prepareHitPoints.call(this, hp, options);
    if ( !ACTOR_TYPES.includes(this.parent.type) ) return;
    const penalty = woundPenalty(this.parent);
    if ( !penalty ) return;
    hp.max = Math.max(0, hp.max - penalty);
    hp.effectiveMax = Math.max(hp.max + (hp.tempmax ?? 0), 0);
    hp.value = Math.min(hp.value, hp.effectiveMax);
    hp.damage = hp.effectiveMax - hp.value;
    hp.pct = Math.clamp(hp.effectiveMax ? (hp.value / hp.effectiveMax) * 100 : 0, 0, 100);
  };

  const actorClass = CONFIG.Actor.documentClass.prototype;
  const getRollData = actorClass.getRollData;
  actorClass.getRollData = function(options) {
    return Object.assign(getRollData.call(this, options), { wounds: countWounds(getWounds(this)) });
  };

  game.dnd5e.wounds = { get: getWounds, add: addWounds, change: changeWound, remove: removeWound };

  Hooks.on("dnd5e.applyDamage", onApplyDamage);
  Hooks.on("dnd5e.restCompleted", onRestCompleted);
  for ( const sheet of ["CharacterActorSheet", "NPCActorSheet"] ) Hooks.on(`render${sheet}`, injectWounds);
}
