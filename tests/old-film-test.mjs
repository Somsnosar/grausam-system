import assert from "node:assert/strict";
import { applyOldFilm, oldFilmSettings, removeOldFilm } from "../module/old-film.mjs";

const scene = flags => ({ getFlag: () => flags });
const tickers = new Set();
globalThis.PIXI = { Filter: class { constructor(v, f, uniforms) { this.uniforms = uniforms; } destroy() {} } };
globalThis.canvas = {
  scene: scene(), stage: { filters: null, filterArea: null },
  app: { renderer: { resolution: 1, screen: "screen" }, ticker: { add: f => tickers.add(f), remove: f => tickers.delete(f) } }
};

assert.equal(oldFilmSettings(scene()).enabled, true);
assert.equal(oldFilmSettings(scene({ sepia: 1 })).noise, 0.5);

applyOldFilm();
applyOldFilm();
assert.equal(canvas.stage.filters.length, 1);
assert.equal(tickers.size, 1);

canvas.scene = scene({ sepia: 0.8 });
applyOldFilm();
assert.equal(canvas.stage.filters[0].uniforms.sepia, 0.8);

canvas.scene = scene({ enabled: false });
applyOldFilm();
assert.equal(canvas.stage.filters, null);
assert.equal(canvas.stage.filterArea, null);
assert.equal(tickers.size, 0);
removeOldFilm();
console.log("old film: ok");
