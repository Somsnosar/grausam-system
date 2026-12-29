import {
  BASIC_SUBSTANCES, DOSES, MAX_GRAMS, canPrepare, matchesSubstance, missingIngredients, onHand, planConsumption,
  substanceItemData, temperament, temperamentOptions, totalGrams
} from "./suffumigation-rules.mjs";
import { canMakeMedicine } from "./diseases.mjs";
import { chooseDocument, createChooserClass } from "./wounds.mjs";

const TAB = "suffumigation";
const PACK = "dnd5e.substances";
const TEMPLATES = "systems/dnd5e/templates/apps/suffumigation";
const ALIGNMENTS = { "-2": "melancholic", "-1": "phlegmatic", 0: "perfect", 1: "sanguine", 2: "choleric" };
const TARGETS = { burn: { type: "sphere", size: "15" }, scatter: { type: "cone", size: "10" } };

function localize(key, data) {
  const id = `DND5E.Suffumigation.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

export function getNotebook(actor) {
  const data = actor.flags.dnd5e?.suffumigation ?? {};
  return foundry.utils.deepClone({
    substances: data.substances ?? BASIC_SUBSTANCES,
    mixtures: data.mixtures ?? []
  });
}

function save(actor, key, entries) {
  return actor.update({ [`flags.dnd5e.suffumigation.${key}`]: entries });
}

function upsert(actor, key, entry) {
  const entries = getNotebook(actor)[key];
  const index = entries.findIndex(e => e.id === entry.id);
  if ( index < 0 ) entries.push(entry);
  else entries[index] = entry;
  return save(actor, key, entries);
}

function remove(actor, key, id) {
  const notebook = getNotebook(actor);
  if ( (key === "substances") && notebook.mixtures.some(m => m.ingredients.some(i => i.substanceId === id)) ) {
    return ui.notifications.warn(localize("InUse"));
  }
  return save(actor, key, notebook[key].filter(e => e.id !== id));
}

function isSubstance(item) {
  return (item.type === "loot") && (item.system.type?.value === "substance");
}

function getStacks(actor) {
  return actor.items.filter(isSubstance).map(item => ({
    id: item.id, name: item.name, quantity: item.system.quantity, substanceId: item.flags.dnd5e?.substanceId
  }));
}

function missingLabel(missing, substances) {
  return missing.map(({ substanceId, grams }) => localize("Missing", {
    grams, name: substances.find(s => s.id === substanceId)?.name ?? alignmentLabel(null)
  })).join(", ");
}

async function discover(item) {
  const actor = item.parent;
  if ( (actor?.type !== "character") || !isSubstance(item) ) return;
  const stack = { name: item.name, substanceId: item.flags.dnd5e?.substanceId };
  if ( getNotebook(actor).substances.some(substance => matchesSubstance(stack, substance)) ) return;
  const id = stack.substanceId ?? foundry.utils.randomID();
  if ( !stack.substanceId ) await item.update({ "flags.dnd5e.substanceId": id });
  await upsert(actor, "substances", { id, name: item.name, alignment: null, notes: "" });
}

function renameUnstudied(item) {
  const actor = item.parent;
  const substance = getNotebook(actor).substances.find(s => s.id === item.flags.dnd5e?.substanceId);
  if ( !substance || (substance.alignment !== null) || substance.notes ) return;
  return upsert(actor, "substances", { ...substance, name: item.name });
}

function onCreateItem(item, options, userId) {
  if ( userId === game.userId ) return discover(item);
}

function onUpdateItem(item, changes, options, userId) {
  if ( (userId !== game.userId) || (item.parent?.type !== "character") || !isSubstance(item) ) return;
  if ( changes.system?.type?.value ) return discover(item);
  if ( changes.name ) return renameUnstudied(item);
}

async function fillCompendium() {
  const pack = game.packs.get(PACK);
  if ( !pack || (game.users.activeGM?.id !== game.user.id) ) return;
  if ( (await pack.getIndex()).size ) return;
  const { locked } = pack;
  if ( locked ) await pack.configure({ locked: false });
  await Item.implementation.createDocuments(BASIC_SUBSTANCES.map(substanceItemData), { pack: PACK, keepId: true });
  if ( locked ) await pack.configure({ locked: true });
}

function alignmentLabel(value) {
  return localize(`Alignment.${ALIGNMENTS[value] ?? "unknown"}`);
}

function temperamentLabel(mixture, substances) {
  const options = temperamentOptions(temperament(mixture.ingredients, substances));
  if ( !options.length ) return alignmentLabel(null);
  return options.map(alignmentLabel).join(` ${localize("Or")} `);
}

function escape(text) {
  return foundry.utils.escapeHTML(String(text ?? ""));
}

function description(mixture, substances, alignment) {
  const ingredients = mixture.ingredients.map(({ substanceId, grams, how }) => {
    const name = substances.find(s => s.id === substanceId)?.name ?? alignmentLabel(null);
    return `<li>${escape(name)}, ${grams} g${how ? `: ${escape(how)}` : ""}</li>`;
  }).join("");
  const procedure = ["mixing", "moisture", "aging", "concentration"].filter(key => mixture[key])
    .map(key => `<p><strong>${localize(`Field.${key}`)}:</strong> ${escape(mixture[key])}</p>`).join("");
  const temper = `<p><strong>${localize("Temperament")}:</strong> ${alignmentLabel(alignment)}</p>`;
  return `${temper}<p><strong>${localize("Field.use")}:</strong> ${localize(`Use.${mixture.use}`)}</p>`
    + `<ul>${ingredients}</ul>${procedure}`;
}

function activity(use) {
  const data = {
    _id: `suff${use}`.padEnd(16, "0"),
    type: "utility",
    name: localize(`Use.${use}`),
    activation: { type: "action", override: true },
    consumption: { targets: [{ type: "itemUses", value: `${DOSES[use]}` }] }
  };
  if ( TARGETS[use] ) data.target = { template: { ...TARGETS[use], units: "ft" }, override: true };
  return data;
}

async function rollAlignment(value) {
  const options = temperamentOptions(value);
  if ( options.length < 2 ) return options[0] ?? null;
  const { total } = await new Roll("1d2").evaluate();
  return options[total - 1];
}

export async function prepareMixture(actor, id) {
  if ( !canMakeMedicine(actor) ) {
    return ui.notifications.warn(game.i18n.format("DND5E.Disease.Tremors", { name: actor.name }));
  }
  const { mixtures, substances } = getNotebook(actor);
  const mixture = mixtures.find(m => m.id === id);
  if ( !mixture || !canPrepare(mixture.ingredients) ) return ui.notifications.warn(localize("TooHeavy"));
  const stacks = getStacks(actor);
  const plan = planConsumption(mixture.ingredients, substances, stacks);
  if ( !plan ) {
    const missing = missingIngredients(mixture.ingredients, substances, stacks);
    return ui.notifications.warn(missingLabel(missing, substances));
  }
  const alignment = await rollAlignment(temperament(mixture.ingredients, substances));
  const activities = Object.fromEntries(Object.keys(DOSES).map(activity).map(a => [a._id, a]));
  if ( plan.updates.length ) await actor.updateEmbeddedDocuments("Item", plan.updates);
  if ( plan.deletes.length ) await actor.deleteEmbeddedDocuments("Item", plan.deletes);
  const [item] = await actor.createEmbeddedDocuments("Item", [{
    name: mixture.name,
    type: "consumable",
    img: "systems/dnd5e/icons/svg/items/consumable.svg",
    system: {
      description: { value: description(mixture, substances, alignment) },
      uses: { max: `${totalGrams(mixture.ingredients)}`, spent: 0, autoDestroy: true },
      activities
    },
    flags: { dnd5e: { mixtureId: mixture.id } }
  }]);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${localize("Prepared", { name: actor.name, mixture: escape(mixture.name) })}</p>`
  });
  return item;
}

export function restPreparations(actor) {
  if ( (actor.type !== "character") || !canMakeMedicine(actor) ) return [];
  const { mixtures, substances } = getNotebook(actor);
  const stacks = getStacks(actor);
  const ready = mixtures.filter(m => canPrepare(m.ingredients)
    && !missingIngredients(m.ingredients, substances, stacks).length);
  return ready.map(mixture => ({
    label: localize("PrepareChoice", { mixture: mixture.name }),
    run: async () => {
      await prepareMixture(actor, mixture.id);
      return true;
    }
  }));
}

function formDialog(sheet, DialogClass, { title, template, context }) {
  class NotebookDialog extends DialogClass {
    static PARTS = { ...DialogClass.PARTS, content: { template: `${TEMPLATES}/${template}.hbs` } };

    async _prepareContentContext(partContext) {
      return Object.assign(partContext, context);
    }
  }
  return new Promise(resolve => {
    let result = null;
    const dialog = new NotebookDialog({
      position: { width: 500 },
      window: { title },
      buttons: [{ action: "ok", label: localize("Save"), icon: "fa-solid fa-check", default: true }],
      form: {
        handler: async (event, form, formData) => {
          result = foundry.utils.expandObject(formData.object);
          await dialog.close();
        }
      }
    });
    dialog.addEventListener("close", () => resolve(result), { once: true });
    sheet._renderChild(dialog);
  });
}

function options(keys, prefix) {
  return keys.map(value => ({ value, label: localize(`${prefix}.${value}`) }));
}

async function editSubstance(sheet, DialogClass, id) {
  const existing = getNotebook(sheet.actor).substances.find(s => s.id === id);
  const data = await formDialog(sheet, DialogClass, {
    title: localize("Substance"),
    template: "substance",
    context: {
      substance: { ...existing, alignment: `${existing?.alignment ?? ""}` },
      alignments: ["-2", "-1", "0", "1", "2"].map(value => ({ value, label: alignmentLabel(value) })),
      unknown: alignmentLabel(null)
    }
  });
  if ( !data?.name?.trim() ) return;
  return upsert(sheet.actor, "substances", {
    id: existing?.id ?? foundry.utils.randomID(),
    name: data.name.trim(),
    alignment: data.alignment === "" ? null : Number(data.alignment),
    notes: data.notes
  });
}

async function editMixture(sheet, DialogClass, id) {
  const { substances, mixtures } = getNotebook(sheet.actor);
  const existing = mixtures.find(m => m.id === id);
  const data = await formDialog(sheet, DialogClass, {
    title: localize("Mixture"),
    template: "mixture",
    context: {
      mixture: existing ?? { use: "burn" },
      maxGrams: MAX_GRAMS,
      uses: options(Object.keys(DOSES), "Use"),
      ingredients: substances.map(substance => ({
        ...substance, ...existing?.ingredients.find(i => i.substanceId === substance.id)
      }))
    }
  });
  if ( !data?.name?.trim() ) return;
  const ingredients = substances.map(({ id }) => ({
    substanceId: id, grams: Number(data.grams?.[id]) || 0, how: data.how?.[id] ?? ""
  })).filter(ingredient => ingredient.grams > 0);
  const { grams, how, name, ...fields } = data;
  return upsert(sheet.actor, "mixtures", {
    ...fields, id: existing?.id ?? foundry.utils.randomID(), name: name.trim(), ingredients
  });
}

function prepareTabContext(actor, context) {
  const { substances, mixtures } = getNotebook(actor);
  const stacks = getStacks(actor);
  context.substances = substances.map(s => ({ ...s, label: alignmentLabel(s.alignment), onHand: onHand(stacks, s) }));
  context.mixtures = mixtures.map(mixture => {
    const missing = missingIngredients(mixture.ingredients, substances, stacks);
    return {
      ...mixture,
      grams: totalGrams(mixture.ingredients),
      missing: missingLabel(missing, substances),
      preparable: canPrepare(mixture.ingredients) && !missing.length,
      temperament: temperamentLabel(mixture, substances)
    };
  });
  context.maxGrams = MAX_GRAMS;
  context.isGM = game.user.isGM;
}

function addTab(sheetClass) {
  const { tabs, ...parts } = sheetClass.PARTS;
  sheetClass.PARTS = {
    ...parts,
    [TAB]: {
      container: { classes: ["tab-body"], id: "tabs" },
      template: "systems/dnd5e/templates/actors/tabs/character-suffumigation.hbs",
      scrollable: [""]
    },
    tabs
  };
  const index = sheetClass.TABS.findIndex(t => t.tab === "biography");
  sheetClass.TABS.splice(index, 0, { tab: TAB, label: "DND5E.Suffumigation.Title", icon: "fas fa-fire" });
}

function toggleCreateButton(sheet, tab) {
  const button = sheet.element?.querySelector(".create-child");
  if ( !button ) return;
  button.style.display = tab === TAB ? "block" : "";
  if ( tab === TAB ) button.ariaLabel = localize("Add");
}

export function registerSuffumigationHooks({ Dialog5e, sheetClass }) {
  const ChooserClass = createChooserClass(Dialog5e, () => [
    { type: "mixture", label: localize("Mixture"), icon: "systems/dnd5e/icons/svg/items/consumable.svg" },
    { type: "substance", label: localize("Substance"), icon: "systems/dnd5e/icons/svg/items/loot.svg" }
  ]);
  addTab(sheetClass);
  CONFIG.DND5E.lootTypes.substance = { label: "DND5E.Suffumigation.Substance" };
  Hooks.on("createItem", onCreateItem);
  Hooks.on("updateItem", onUpdateItem);
  Hooks.once("ready", fillCompendium);

  Object.assign(sheetClass.DEFAULT_OPTIONS.actions, {
    editSubstance(event, target) { return editSubstance(this, Dialog5e, target.dataset.id); },
    deleteSubstance(event, target) { return remove(this.actor, "substances", target.dataset.id); },
    editMixture(event, target) { return editMixture(this, Dialog5e, target.dataset.id); },
    deleteMixture(event, target) { return remove(this.actor, "mixtures", target.dataset.id); },
    prepareMixture(event, target) { return prepareMixture(this.actor, target.dataset.id); }
  });

  const { _preparePartContext, _addDocument, changeTab, _onRender } = sheetClass.prototype;
  sheetClass.prototype._preparePartContext = async function(partId, context, renderOptions) {
    context = await _preparePartContext.call(this, partId, context, renderOptions);
    if ( partId === TAB ) prepareTabContext(this.actor, context);
    return context;
  };
  sheetClass.prototype._addDocument = async function(event, target) {
    if ( this.tabGroups.primary !== TAB ) return _addDocument.call(this, event, target);
    const choice = await chooseDocument(this, ChooserClass);
    if ( choice?.type === "substance" ) return editSubstance(this, Dialog5e);
    if ( choice?.type === "mixture" ) return editMixture(this, Dialog5e);
  };
  sheetClass.prototype.changeTab = function(tab, group, changeOptions) {
    changeTab.call(this, tab, group, changeOptions);
    if ( group === "primary" ) toggleCreateButton(this, tab);
  };
  sheetClass.prototype._onRender = async function(context, renderOptions) {
    await _onRender.call(this, context, renderOptions);
    toggleCreateButton(this, this.tabGroups.primary);
  };

  game.dnd5e.suffumigation = { get: getNotebook, prepare: prepareMixture };
}
