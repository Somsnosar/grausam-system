// obscurity: a target shows an alternate image where a viewer's insight reveals it

import { obscurityDC, revealingShapes } from "./insight.mjs";

const OVERLAY = "dnd5e-reveal";

/* -------------------------------------------- */
/*  target settings                             */
/* -------------------------------------------- */

/** dc of a target with no dc set: from the actor's cr or level, else 10 */
export function defaultDC(doc) {
  const actor = doc.actor;
  if ( !actor ) return obscurityDC(0);
  const { details } = actor.system;
  return obscurityDC(actor.type === "npc" ? details.cr : details.level);
}

/** the obscured settings of a token or tile, or null when it is not obscured */
export function targetSettings(placeable) {
  const doc = placeable.document;
  const image = doc.getFlag("dnd5e", "obscuredImage");
  if ( !doc.getFlag("dnd5e", "obscured") || !image ) return null;
  return { image, dc: doc.getFlag("dnd5e", "obscurityDC") ?? defaultDC(doc) };
}

/* -------------------------------------------- */
/*  reveal sources                              */
/* -------------------------------------------- */

/** tokens the viewer sees through: a gm sees through selected characters, a player through owned tokens */
export function viewerTokens() {
  if ( game.user.isGM ) return canvas.tokens.controlled.filter(t => t.actor?.type === "character");
  return canvas.tokens.placeables.filter(t => t.isOwner);
}

/** shape of an effect's reveal area: a circle, or a wall-blocked sight polygon */
function effectShape(token, reveal) {
  const origin = token.center;
  const radius = reveal.radius * canvas.dimensions.distancePixels;
  if ( reveal.walls ) return CONFIG.Canvas.polygonBackends.sight.create(origin, { type: "sight", radius });
  return new PIXI.Circle(origin.x, origin.y, radius).toPolygon();
}

/**
 * Every area that reveals things for these viewers: vision, then effects.
 * An effect sets flags.dnd5e.reveal.radius (feet), and optionally insight, walls, and public.
 */
export function revealSources(viewers) {
  const sources = [];
  for ( const token of viewers ) {
    // vision of owned tokens is shared natively, so a summon adds its own source
    if ( token.vision?.active ) sources.push({ insight: insightOf(token), shape: token.vision.shape });
  }
  for ( const token of canvas.tokens.placeables ) {
    const reveal = token.actor?.flags?.dnd5e?.reveal;
    if ( !reveal?.radius || !(reveal.public || viewers.includes(token)) ) continue;
    sources.push({ insight: reveal.insight ?? insightOf(token), shape: effectShape(token, reveal) });
  }
  return sources;
}

function insightOf(token) {
  return token.actor?.system.abilities?.ins?.mod ?? 0;
}

/* -------------------------------------------- */
/*  overlay                                     */
/* -------------------------------------------- */

/** remove the overlay and mask from a mesh */
function clearOverlay(mesh) {
  for ( const child of mesh.children.filter(c => c.name === OVERLAY) ) child.destroy();
}

/** draw polygons, given as flat point lists in mesh space, into a mask */
function drawMask(mask, polygons) {
  for ( const points of polygons ) {
    if ( mask.poly ) mask.poly(points).fill(0xffffff);
    else mask.beginFill(0xffffff).drawPolygon(points).endFill();
  }
}

/** convert a canvas polygon to a flat point list in the mesh's own space */
function toMeshSpace(mesh, polygon) {
  const points = [];
  for ( let i = 0; i < polygon.points.length; i += 2 ) {
    const local = mesh.toLocal(new PIXI.Point(polygon.points[i], polygon.points[i + 1]), canvas.stage);
    points.push(local.x, local.y);
  }
  return points;
}

/** show the alternate image over a token or tile, only inside the areas that reveal it */
async function refreshOverlay(placeable) {
  const mesh = placeable.mesh;
  if ( !mesh ) return;
  const run = placeable._dnd5eRevealRun = (placeable._dnd5eRevealRun ?? 0) + 1;
  clearOverlay(mesh);

  const target = targetSettings(placeable);
  if ( !target ) return;
  const viewers = viewerTokens();
  const seesAll = game.user.isGM && !viewers.length;
  const shapes = seesAll ? [] : revealingShapes(revealSources(viewers), target.dc);
  if ( !seesAll && !shapes.length ) return;

  const texture = await foundry.canvas.loadTexture(target.image);
  if ( run !== placeable._dnd5eRevealRun ) return;
  const overlay = new PIXI.Sprite(texture);
  overlay.name = OVERLAY;
  overlay.anchor.copyFrom(mesh.anchor);
  overlay.width = mesh.texture.width;
  overlay.height = mesh.texture.height;
  mesh.addChild(overlay);

  if ( seesAll ) return;
  const mask = new PIXI.Graphics();
  mask.name = OVERLAY;
  drawMask(mask, shapes.map(shape => toMeshSpace(mesh, shape)));
  mesh.addChild(mask);
  overlay.mask = mask;
}

function refreshAll() {
  for ( const placeable of [...canvas.tokens.placeables, ...canvas.tiles.placeables] ) {
    refreshOverlay(placeable).catch(err => console.error(err));
  }
}

/* -------------------------------------------- */
/*  token and tile configuration                */
/* -------------------------------------------- */

/** add the obscured settings below disposition (tokens) or the image (tiles) */
function injectConfig(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if ( !root || root.querySelector(".dnd5e-obscurity") ) return;
  const { createFormGroup, createCheckboxInput, createNumberInput } = foundry.applications.fields;
  const doc = app.document;
  const flag = key => doc.getFlag("dnd5e", key);

  const checkbox = createCheckboxInput({ name: "flags.dnd5e.obscured", value: !!flag("obscured") });
  const dc = createNumberInput({ name: "flags.dnd5e.obscurityDC", value: flag("obscurityDC"), step: 1 });
  dc.placeholder = String(defaultDC(doc));
  const picker = document.createElement("file-picker");
  picker.setAttribute("name", "flags.dnd5e.obscuredImage");
  picker.setAttribute("type", "imagevideo");
  picker.setAttribute("value", flag("obscuredImage") ?? "");

  const settings = document.createElement("div");
  settings.hidden = !checkbox.checked;
  settings.append(
    createFormGroup({ label: "DND5E.Obscurity.DC", hint: "DND5E.Obscurity.DCHint", input: dc, localize: true }),
    createFormGroup({ label: "DND5E.Obscurity.Image", hint: "DND5E.Obscurity.ImageHint", input: picker, localize: true })
  );
  checkbox.addEventListener("change", () => settings.hidden = !checkbox.checked);

  const wrapper = document.createElement("div");
  wrapper.classList.add("dnd5e-obscurity");
  wrapper.append(
    createFormGroup({ label: "DND5E.Obscurity.Obscured", hint: "DND5E.Obscurity.ObscuredHint", input: checkbox, localize: true }),
    settings
  );

  const field = root.querySelector('[name="disposition"]') ?? root.querySelector('[name="texture.src"]');
  const anchor = field?.closest(".form-group");
  if ( anchor ) anchor.after(wrapper);
  else (root.querySelector(".tab") ?? root).append(wrapper);
}

/* -------------------------------------------- */

/** register the hooks for obscured targets and the config fields */
export function registerObscurityHooks() {
  const redraw = foundry.utils.debounce(refreshAll, 50);
  for ( const hook of [
    "canvasReady", "refreshToken", "refreshTile", "sightRefresh", "controlToken", "updateActor", "updateToken",
    "updateTile", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"
  ] ) Hooks.on(hook, redraw);

  // the token config is a dnd5e subclass, so the hook may fire under either name
  for ( const hook of ["renderTokenConfig", "renderTokenConfig5e", "renderTileConfig"] ) Hooks.on(hook, injectConfig);
}
