import { hasHighGround, isShielded, isSurrounding, reachDistance } from "./positioning-rules.mjs";

const BONUS = 2;
const HELPLESS = ["dead", "incapacitated", "paralyzed", "petrified", "stunned", "unconscious"];
const MODIFIERS = ["surrounding", "highGround"];

function localize(key, data) {
  const id = `DND5E.Positioning.${key}`;
  return data ? game.i18n.format(id, data) : game.i18n.localize(id);
}

function isActive() {
  return !!canvas?.ready && (canvas.scene.getFlag("dnd5e", "positioning") !== false);
}

function sizeOf(actor) {
  return Math.max(0, Object.keys(CONFIG.DND5E.actorSizes).indexOf(actor?.system.traits?.size));
}

function rectOf(token) {
  const { x, y, w, h } = token;
  return { x, y, w, h, size: sizeOf(token.actor) };
}

function reachOf(actor) {
  const reaches = actor.items
    .filter(item => (item.type === "weapon") && (item.system.attackType === "melee") && item.system.equipped)
    .map(item => item.system.range?.reach ?? 5);
  return Math.max(5, ...reaches);
}

function distance(a, b) {
  return reachDistance(a, b, canvas.grid.size, canvas.grid.distance);
}

function canThreaten(ally, target) {
  const { actor } = ally;
  const hp = actor?.system.attributes?.hp;
  if ( !actor || ally.document.hidden || (hp?.max && (hp.value <= 0)) ) return false;
  if ( HELPLESS.some(status => actor.statuses.has(status)) ) return false;
  const reach = reachOf(actor);
  return (distance(ally, target) <= reach)
    && (Math.abs(ally.document.elevation - target.document.elevation) <= reach);
}

export function surrounding(attacker, target) {
  if ( attacker.document.disposition === target.document.disposition ) return false;
  if ( distance(attacker, target) > reachOf(attacker.actor) ) return false;
  const allies = canvas.tokens.placeables.filter(token => (token !== attacker) && (token !== target)
    && (token.document.disposition === attacker.document.disposition) && canThreaten(token, target));
  return isSurrounding({ attacker: rectOf(attacker), allies: allies.map(rectOf), target: rectOf(target) });
}

function highGround(attacker, target, activity) {
  const normalRange = activity.item.system.range?.value ?? activity.range?.value ?? 0;
  return hasHighGround({
    attackerElevation: attacker.document.elevation,
    targetElevation: target.document.elevation,
    distance: canvas.grid.measurePath([attacker.center, target.center]).distance,
    normalRange
  });
}

function attackerToken(actor) {
  const { token } = ChatMessage.getSpeaker({ actor });
  return canvas.tokens.get(token) ?? actor.getActiveTokens()[0] ?? null;
}

function onPreRollAttack(config) {
  if ( !isActive() || (game.user.targets.size !== 1) ) return;
  const activity = config.subject;
  const attacker = attackerToken(activity.actor);
  const [target] = game.user.targets;
  if ( !attacker || !target.actor || (attacker === target) ) return;
  const melee = activity.attack.type.value === "melee";
  config.dnd5ePosition = {
    melee,
    surrounding: melee && surrounding(attacker, target),
    highGround: highGround(attacker, target, activity)
  };
}

export function positionFields(position, attackModes=[]) {
  if ( !position ) return [];
  const { BooleanField } = foundry.data.fields;
  const canRange = !position.melee || attackModes.some(mode => mode.value?.startsWith("thrown"));
  return MODIFIERS.filter(key => key === "highGround" ? canRange : position.melee).map(key => ({
    field: new BooleanField({ label: localize(key) }),
    name: `position.${key}`,
    value: position[key]
  }));
}

function onBuildAttack(process, config, index, { formData }={}) {
  const position = process.dnd5ePosition;
  if ( !position ) return;
  const mode = formData?.get("attackMode") ?? process.attackMode;
  const ranged = !position.melee || !!mode?.startsWith("thrown");
  const key = ranged ? "highGround" : "surrounding";
  const ticked = formData?.object[`position.${key}`] ?? position[key];
  if ( !ticked ) return;
  config.parts.push(`@${key}`);
  config.data = { ...config.data, [key]: BONUS };
}

function boxOf(token) {
  const d = Math.max(1, token.document.width) * canvas.grid.distance;
  return { ...rectOf(token), z: token.document.elevation, d };
}

function templateOrigin(activityUuid) {
  const placed = collection => [...(collection ?? [])].filter(d => d.flags?.dnd5e?.origin === activityUuid).pop();
  const template = placed(canvas.scene.templates);
  const middle = canvas.grid.distance / 2;
  if ( template ) return { x: template.x, y: template.y, z: (template.elevation ?? 0) + middle };
  const shape = placed(canvas.scene.regions)?.shapes[0];
  const bottom = placed(canvas.scene.regions)?.elevation?.bottom ?? 0;
  return shape ? { x: shape.x, y: shape.y, z: bottom + middle } : null;
}

function onPreRollSave(config, dialog, message) {
  if ( !isActive() ) return;
  const id = config.event?.target?.closest?.("[data-message-id]")?.dataset.messageId;
  const activity = game.messages.get(id)?.flags?.dnd5e?.activity?.uuid;
  const origin = activity && templateOrigin(activity);
  const target = canvas.tokens.get(config.subject.token?.id) ?? config.subject.getActiveTokens()[0];
  if ( !origin || !target ) return;
  const others = canvas.tokens.placeables.filter(t => (t !== target) && t.actor && !t.document.hidden);
  if ( !isShielded(origin, boxOf(target), others.map(boxOf)) ) return;
  config.advantage = true;
  foundry.utils.setProperty(message, "data.flags.dnd5e.positioning", "shielded");
}

function onRenderMessage(message, html) {
  const key = message.flags?.dnd5e?.positioning;
  if ( !game.user.isGM || !key ) return;
  const note = Object.assign(document.createElement("p"), { className: "hint", textContent: localize(key) });
  html.querySelector(".message-content")?.append(note);
}

function injectSceneConfig(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if ( !root || root.querySelector("[data-dnd5e-positioning]") ) return;
  const { createFormGroup, createCheckboxInput } = foundry.applications.fields;
  const input = createCheckboxInput({
    name: "flags.dnd5e.positioning", value: app.document.getFlag("dnd5e", "positioning") !== false
  });
  const group = createFormGroup({ label: "DND5E.Positioning.SceneToggle", input, localize: true });
  group.dataset.dnd5ePositioning = "";
  root.querySelector('.tab[data-tab="misc"]')?.append(group);
}

export function registerPositioningHooks() {
  Hooks.on("dnd5e.preRollAttackV2", onPreRollAttack);
  Hooks.on("dnd5e.postBuildAttackRollConfig", onBuildAttack);
  Hooks.on("dnd5e.preRollSavingThrowV2", onPreRollSave);
  Hooks.on("renderChatMessageHTML", onRenderMessage);
  Hooks.on("renderSceneConfig", injectSceneConfig);
}
