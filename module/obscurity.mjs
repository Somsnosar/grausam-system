import { INSIGHT_DC, revealingShapes } from "./insight.mjs";

const OVERLAY = "dnd5e-obscured";

export function targetSettings(placeable) {
  const doc = placeable.document;
  const fake = doc.getFlag("dnd5e", "fakeImage");
  if ( !fake ) return null;
  return { fake, dc: doc.getFlag("dnd5e", "insightDC") ?? INSIGHT_DC };
}

export function viewerTokens() {
  if ( game.user.isGM ) return canvas.tokens.controlled.filter(t => t.actor?.type === "character");
  return canvas.tokens.placeables.filter(t => t.isOwner);
}

function insightOf(token) {
  return token.actor?.system.abilities?.ins?.mod ?? token.actor?.system.skills?.ins?.total ?? 0;
}

function effectShape(token, reveal) {
  const origin = token.center;
  const radius = reveal.radius * canvas.dimensions.distancePixels;
  if ( reveal.walls ) return CONFIG.Canvas.polygonBackends.sight.create(origin, { type: "sight", radius });
  return new PIXI.Circle(origin.x, origin.y, radius).toPolygon();
}

export function revealSources(viewers) {
  const sources = [];
  for ( const token of viewers ) {
    if ( token.vision?.active ) sources.push({ insight: insightOf(token), reduction: 0, shape: token.vision.los });
  }
  // effect areas use flags.dnd5e.reveal: radius in feet, reduction, walls
  const insight = viewers.length ? Math.max(...viewers.map(insightOf)) : 0;
  for ( const token of canvas.tokens.placeables ) {
    const reveal = token.actor?.flags?.dnd5e?.reveal;
    if ( !reveal?.radius ) continue;
    sources.push({ insight, reduction: reveal.reduction ?? 0, shape: effectShape(token, reveal) });
  }
  return sources;
}

function clearOverlay(mesh) {
  for ( const child of mesh.children.filter(c => c.name === OVERLAY) ) child.destroy();
}

function toMeshSpace(mesh, polygon) {
  const points = [];
  for ( let i = 0; i < polygon.points.length; i += 2 ) {
    const local = mesh.toLocal(new PIXI.Point(polygon.points[i], polygon.points[i + 1]), canvas.stage);
    points.push(local.x, local.y);
  }
  return points;
}

function holeMask(mesh, holes) {
  const { width, height } = mesh.texture;
  const mask = new PIXI.Graphics();
  mask.name = OVERLAY;
  if ( mask.rect ) {
    // pixi 8 and pixi 7 draw holes differently
    mask.rect(-width, -height, width * 2, height * 2).fill(0xffffff);
    for ( const points of holes ) mask.poly(points).cut();
  } else {
    mask.beginFill(0xffffff).drawRect(-width, -height, width * 2, height * 2);
    for ( const points of holes ) mask.beginHole().drawPolygon(points).endHole();
    mask.endFill();
  }
  return mask;
}

export async function refreshOverlay(placeable) {
  const mesh = placeable.mesh;
  if ( !mesh ) return;
  const run = placeable._dnd5eRun = (placeable._dnd5eRun ?? 0) + 1;
  clearOverlay(mesh);

  const target = targetSettings(placeable);
  const viewers = viewerTokens();
  if ( !target || (game.user.isGM && !viewers.length) ) return;
  const shapes = revealingShapes(revealSources(viewers), target.dc);

  const texture = await foundry.canvas.loadTexture(target.fake);
  if ( run !== placeable._dnd5eRun ) return;
  const overlay = new PIXI.Sprite(texture);
  overlay.name = OVERLAY;
  overlay.anchor.copyFrom(mesh.anchor);
  overlay.width = mesh.texture.width;
  overlay.height = mesh.texture.height;
  mesh.addChild(overlay);

  if ( !shapes.length ) return;
  const mask = holeMask(mesh, shapes.map(shape => toMeshSpace(mesh, shape)));
  mesh.addChild(mask);
  overlay.mask = mask;
}

function refreshAll() {
  for ( const placeable of [...canvas.tokens.placeables, ...canvas.tiles.placeables] ) {
    refreshOverlay(placeable).catch(err => console.error(err));
  }
}

function injectConfig(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if ( !root || root.querySelector("[data-dnd5e-obscurity]") ) return;
  const { createFormGroup, createNumberInput } = foundry.applications.fields;
  const doc = app.document;

  const picker = document.createElement("file-picker");
  picker.setAttribute("name", "flags.dnd5e.fakeImage");
  picker.setAttribute("type", "imagevideo");
  picker.setAttribute("value", doc.getFlag("dnd5e", "fakeImage") ?? "");
  const fakeGroup = createFormGroup({ label: "DND5E.Obscurity.FakeImage", input: picker, localize: true });

  const dc = createNumberInput({ name: "flags.dnd5e.insightDC", value: doc.getFlag("dnd5e", "insightDC"), step: 1 });
  dc.placeholder = String(INSIGHT_DC);
  const dcGroup = createFormGroup({ label: "DND5E.Obscurity.DC", input: dc, localize: true });

  for ( const group of [fakeGroup, dcGroup] ) group.dataset.dnd5eObscurity = "";
  const groupOf = name => root.querySelector(`[name="${name}"]`)?.closest(".form-group");
  const imageGroup = groupOf("texture.src");
  const dispositionGroup = groupOf("disposition");

  if ( imageGroup ) imageGroup.after(fakeGroup);
  else (root.querySelector(".tab") ?? root).append(fakeGroup);
  if ( dispositionGroup ) dispositionGroup.after(dcGroup);
  else fakeGroup.after(dcGroup);
}

export function registerObscurityHooks() {
  const redraw = foundry.utils.debounce(refreshAll, 50);
  for ( const hook of [
    "canvasReady", "refreshToken", "refreshTile", "sightRefresh", "controlToken", "updateActor", "updateToken",
    "updateTile", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"
  ] ) Hooks.on(hook, redraw);

  // dnd5e subclasses the token config, so either hook name may fire
  for ( const hook of ["renderTokenConfig", "renderTokenConfig5e", "renderTileConfig"] ) Hooks.on(hook, injectConfig);
}
