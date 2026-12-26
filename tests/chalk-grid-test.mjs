import assert from "node:assert/strict";
import { applyChalkGrid, registerChalkGridHooks } from "../module/chalk-grid.mjs";

const mesh = { filters: null };
globalThis.PIXI = { Filter: class { constructor(v, f, uniforms) { this.uniforms = uniforms; } destroy() {} } };
globalThis.Hooks = { on: () => {} };
globalThis.CONFIG = { Canvas: { gridStyles: { solidLines: { label: "solid", shaderClass: "shader" } } } };
globalThis.canvas = {
  interface: { grid: { mesh } }, scene: { grid: { style: "chalkLines" } },
  app: { renderer: { resolution: 1, screen: "screen" } }
};

registerChalkGridHooks();
assert.equal(CONFIG.Canvas.gridStyles.chalkLines.shaderClass, "shader");

applyChalkGrid();
applyChalkGrid();
assert.equal(mesh.filters.length, 1);

canvas.scene.grid.style = "solidLines";
applyChalkGrid();
assert.equal(mesh.filters, null);
console.log("chalk grid: ok");
