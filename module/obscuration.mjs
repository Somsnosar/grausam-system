import {
  BRIGHT, DARK, DIM, FOG_LEVELS, brightestSample, extraCover, obscurationBonus, obscurationLevel
} from "./obscuration-rules.mjs";

const FOG = "dnd5e.fog";

function localize(key, data) {
  const id = `DND5E.Obscuration.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

export function isActive() {
  return !!canvas?.ready && (canvas.scene.getFlag("dnd5e", "obscuration") !== false);
}

function samplePoints(token) {
  const { x, y, w, h } = token;
  const elevation = token.document.elevation;
  const inset = 0.2;
  return [[0.5, 0.5], [inset, inset], [1 - inset, inset], [inset, 1 - inset], [1 - inset, 1 - inset]]
    .map(([dx, dy]) => ({ x: x + (w * dx), y: y + (h * dy), elevation }));
}

function globallyLit() {
  const { enabled, darkness } = canvas.scene.environment.globalLight;
  const level = canvas.environment.darknessLevel;
  return enabled && (level >= (darkness?.min ?? 0)) && (level <= (darkness?.max ?? 1));
}

function lightAt({ x, y }) {
  const covers = source => source.active && source.shape?.contains(x, y);
  if ( canvas.effects.darknessSources.some(covers) ) return { light: DARK, magical: true };
  if ( globallyLit() ) return { light: BRIGHT };
  let light = DARK;
  for ( const source of canvas.effects.lightSources ) {
    if ( (source instanceof foundry.canvas.sources.GlobalLightSource) || !covers(source) ) continue;
    if ( Math.hypot(x - source.x, y - source.y) <= source.data.bright ) return { light: BRIGHT };
    light = DIM;
  }
  return { light };
}

export function lighting(token) {
  if ( !canvas.scene.tokenVision ) return { light: BRIGHT };
  return brightestSample(samplePoints(token).map(lightAt));
}

export function fog(token) {
  let level = 0;
  for ( const region of token.document.regions ?? [] ) {
    for ( const behavior of region.behaviors ) {
      if ( (behavior.type !== FOG) || behavior.disabled ) continue;
      level = Math.max(level, FOG_LEVELS[behavior.system.density] ?? 0);
    }
  }
  return level;
}

function sensesOf(token) {
  const senses = token?.actor?.system.attributes?.senses;
  if ( !senses ) return {};
  const scale = senses.units === "m" ? 3.28084 : 1;
  const sceneScale = canvas.grid.units === "m" ? 0.3048 : 1;
  return Object.fromEntries(Object.entries(senses.ranges ?? {})
    .map(([key, range]) => [key, (range ?? 0) * scale * sceneScale]));
}

function distanceBetween(observer, target) {
  const origin = { ...observer.center, elevation: observer.document.elevation };
  return Math.min(...samplePoints(target).map(point => canvas.grid.measurePath([origin, point]).distance));
}

export function level(target, observer) {
  return obscurationLevel({
    lighting: lighting(target),
    fog: fog(target),
    senses: sensesOf(observer),
    distance: observer ? distanceBetween(observer, target) : Infinity
  });
}

function bonusFor(value) {
  const { coverHalf, coverThreeQuarters } = CONFIG.DND5E.statusEffects;
  return obscurationBonus(value, { half: coverHalf.coverBonus, threeQuarters: coverThreeQuarters.coverBonus });
}

function tokenOf(actor, tokenId) {
  return canvas.tokens.get(tokenId) ?? actor?.getActiveTokens()[0] ?? null;
}

function assess(attacker, targetUuid) {
  const target = [...game.user.targets].find(token => token.actor?.uuid === targetUuid);
  if ( !target ) return null;
  const value = level(target, attacker);
  const extra = extraCover(target.actor.coverBonus, bonusFor(value));
  return { name: target.name, level: value, bonus: extra };
}

function onPreCreateMessage(message) {
  const flags = message.flags?.dnd5e;
  if ( !isActive() || (flags?.activity?.type !== "attack") || !flags.targets?.length ) return;
  const attacker = tokenOf(ChatMessage.getSpeakerActor(message.speaker), message.speaker.token);
  if ( !attacker ) return;
  const notes = [];
  const targets = flags.targets.map(descriptor => {
    const result = assess(attacker, descriptor.uuid);
    if ( result?.level ) notes.push(result);
    if ( !result?.bonus || (descriptor.ac === null) ) return descriptor;
    return { ...descriptor, ac: descriptor.ac + result.bonus };
  });
  message.updateSource({
    "flags.dnd5e.targets": targets,
    "flags.dnd5e.obscuration": { targets: notes, attacker: level(attacker) }
  });
}

function onPreRollAttack(config) {
  if ( !isActive() || (game.user.targets.size !== 1) || !Number.isFinite(config.target) ) return;
  const actor = config.subject.actor;
  const attacker = tokenOf(actor, ChatMessage.getSpeaker({ actor }).token);
  const [target] = game.user.targets;
  if ( attacker && target.actor ) config.target += assess(attacker, target.actor.uuid)?.bonus ?? 0;
}

function onPreRollSave(config, dialog, message) {
  if ( !isActive() || (config.ability !== "dex") ) return;
  const id = config.event?.target?.closest?.("[data-message-id]")?.dataset.messageId;
  const origin = game.messages.get(id);
  if ( !origin ) return;
  const caster = tokenOf(ChatMessage.getSpeakerActor(origin.speaker), origin.speaker.token);
  const target = tokenOf(config.subject, config.subject.token?.id);
  if ( !caster || !target || (caster === target) ) return;
  const value = level(target, caster);
  const extra = extraCover(config.subject.coverBonus, bonusFor(value));
  if ( !extra ) return;
  foundry.utils.setProperty(message, "data.flags.dnd5e.obscuration", { targets: [{ level: value }], attacker: 0 });
  const roll = config.rolls[0];
  roll.parts = [...(roll.parts ?? []), "@obscuration"];
  roll.data = { ...roll.data, obscuration: extra };
}

function onRenderMessage(message, html) {
  const data = message.flags?.dnd5e?.obscuration;
  if ( !game.user.isGM || !data ) return;
  const lines = [...new Set(data.targets.map(({ level: value }) =>
    localize("TargetNote", { level: localize(`Level.${value}`) })))];
  if ( data.attacker ) lines.push(localize("AttackerNote", { level: localize(`Level.${data.attacker}`) }));
  if ( !lines.length ) return;
  const note = document.createElement("div");
  note.className = "hint";
  for ( const line of lines ) note.append(Object.assign(document.createElement("p"), { textContent: line }));
  html.querySelector(".message-content")?.append(note);
}

function injectSceneConfig(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if ( !root || root.querySelector("[data-dnd5e-obscuration]") ) return;
  const { createFormGroup, createCheckboxInput } = foundry.applications.fields;
  const input = createCheckboxInput({
    name: "flags.dnd5e.obscuration", value: app.document.getFlag("dnd5e", "obscuration") !== false
  });
  const group = createFormGroup({ label: "DND5E.Obscuration.SceneToggle", input, localize: true });
  group.dataset.dnd5eObscuration = "";
  root.querySelector('.tab[data-tab="misc"]')?.append(group);
}

function createFogBehavior() {
  const { StringField } = foundry.data.fields;
  return class FogRegionBehaviorType extends foundry.data.regionBehaviors.RegionBehaviorType {
    static defineSchema() {
      return {
        density: new StringField({
          required: true, blank: false, initial: "thin", label: "DND5E.Obscuration.Density",
          choices: { thin: "DND5E.Obscuration.Thin", thick: "DND5E.Obscuration.Thick" }
        })
      };
    }
  };
}

export function registerObscurationHooks() {
  CONFIG.RegionBehavior.dataModels[FOG] = createFogBehavior();
  CONFIG.RegionBehavior.typeIcons[FOG] = "fa-solid fa-smog";
  game.dnd5e.obscuration = { level, lighting, fog };

  Hooks.on("preCreateChatMessage", onPreCreateMessage);
  Hooks.on("dnd5e.preRollAttackV2", onPreRollAttack);
  Hooks.on("dnd5e.preRollSavingThrowV2", onPreRollSave);
  Hooks.on("renderChatMessageHTML", onRenderMessage);
  Hooks.on("renderSceneConfig", injectSceneConfig);
}
