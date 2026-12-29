export const FATIGUE_LEVELS = 5;
export const INSANITY_EFFECT_ID = "dnd5einsanity".padEnd(16, "0");

const PHYSICAL = ["str", "dex"];
const MENTAL = ["int", "wis", "cha"];

function clampLevel(level) {
  return Math.min(Math.max(Math.trunc(Number(level) || 0), 0), FATIGUE_LEVELS);
}

export function exhaustionLevel(data) {
  if ( data.traits?.ci?.value?.has("exhaustion") ) return 0;
  return clampLevel(data.attributes.exhaustion);
}

export function insanityLevel(data) {
  if ( data.traits?.ci?.value?.has("insanity") ) return 0;
  return clampLevel(data.attributes.insanity);
}

function lowerScores(data, keys, amount) {
  for ( const key of keys ) {
    const ability = data.abilities[key];
    if ( ability ) ability.value = Math.max(0, ability.value - amount);
  }
}

export function applyFatiguePenalties(data) {
  const insanity = insanityLevel(data);
  lowerScores(data, PHYSICAL, exhaustionLevel(data) * 2);
  lowerScores(data, MENTAL, insanity * 2);
  const proficiencyPenalty = Math.max(0, insanity - 3);
  if ( proficiencyPenalty ) data.attributes.prof = Math.max(0, data.attributes.prof - proficiencyPenalty);
}

export function fatigueSpeedPenalty(data) {
  return exhaustionLevel(data) * 5;
}

function pipRows(type, current) {
  const pips = Array.from({ length: FATIGUE_LEVELS }, (_, index) => {
    const n = index + 1;
    const key = `DND5E.Fatigue.${type}.${n}`;
    const filled = current >= n;
    const label = `${game.i18n.localize(`${key}.Name`)}: ${game.i18n.localize(`${key}.Effect`)}`;
    return { n, filled, label, tooltip: label, classes: filled ? "pip filled" : "pip" };
  });
  return [pips.slice(0, 3), pips.slice(3)];
}

export function fatiguePips(actor) {
  return {
    exhaustion: pipRows("Exhaustion", actor.system.attributes.exhaustion),
    insanity: pipRows("Insanity", actor.system.attributes.insanity)
  };
}

function insanityImage(level) {
  return CONFIG.DND5E.conditionTypes.insanity.img.replace(".svg", `-${level}.svg`);
}

export async function syncInsanityEffect(actor) {
  const level = clampLevel(actor.system._source.attributes.insanity);
  const effect = actor.effects.get(INSANITY_EFFECT_ID);
  if ( !level ) return effect?.delete();
  const data = {
    name: `${game.i18n.localize("DND5E.Insanity")} ${level}`,
    img: insanityImage(level),
    "flags.dnd5e.insanityLevel": level
  };
  if ( effect ) return effect.update(data);
  const created = await ActiveEffect.implementation.fromStatusEffect("insanity", { parent: actor });
  created.updateSource(data);
  return ActiveEffect.implementation.create(created, { parent: actor, keepId: true });
}

function setInsanity(actor, level) {
  return actor.update({ "system.attributes.insanity": clampLevel(level) });
}

function onUpdateActor(actor, changes, options, userId) {
  if ( (userId !== game.userId) || (changes.system?.attributes?.insanity === undefined) ) return;
  return syncInsanityEffect(actor);
}

function onToggleEffect(effect, userId, created) {
  const actor = effect.parent;
  if ( (userId !== game.userId) || (effect.id !== INSANITY_EFFECT_ID) || !actor?.system.attributes ) return;
  const level = actor.system._source.attributes.insanity;
  if ( created && !level ) return setInsanity(actor, 1);
  if ( !created && level ) return setInsanity(actor, 0);
}

function onRenderTokenHUD(hud, html) {
  const level = clampLevel(hud.object.actor?.system.attributes?.insanity);
  const icon = level ? html.querySelector('[data-status-id="insanity"]') : null;
  if ( !icon ) return;
  icon.style.objectPosition = "-100px";
  icon.style.background = `url('${insanityImage(level)}') no-repeat center / contain`;
}

function onClickTokenHUD(event) {
  const { target } = event;
  if ( !target.classList?.contains("effect-control") || (target.dataset.statusId !== "insanity") ) return;
  const actor = canvas.hud.token.object?.actor;
  if ( !actor?.system.attributes ) return;
  event.preventDefault();
  event.stopPropagation();
  setInsanity(actor, actor.system._source.attributes.insanity + (event.button === 0 ? 1 : -1));
}

export function registerFatigueHooks() {
  Hooks.on("updateActor", onUpdateActor);
  Hooks.on("createActiveEffect", (effect, options, userId) => onToggleEffect(effect, userId, true));
  Hooks.on("deleteActiveEffect", (effect, options, userId) => onToggleEffect(effect, userId, false));
  Hooks.on("renderTokenHUD", onRenderTokenHUD);
  for ( const type of ["click", "contextmenu"] ) document.addEventListener(type, onClickTokenHUD, { capture: true });
}
