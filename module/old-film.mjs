const DEFAULTS = { enabled: true, sepia: 0.05, noise: 0.5, noiseSize: 0.7, scratch: 0.05, scratchDensity: 0.3 };

const SLIDERS = {
  sepia: { label: "DND5E.OldFilm.Sepia", min: 0, max: 1, step: 0.05 },
  noise: { label: "DND5E.OldFilm.Noise", min: 0, max: 1, step: 0.05 },
  noiseSize: { label: "DND5E.OldFilm.NoiseSize", min: 0.1, max: 5, step: 0.1 },
  scratch: { label: "DND5E.OldFilm.Scratch", min: 0, max: 1, step: 0.05 },
  scratchDensity: { label: "DND5E.OldFilm.ScratchDensity", min: 0, max: 1, step: 0.05 }
};

// shader adapted from fxmaster, see old-film-license.txt
const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform float time;
uniform float sepia;
uniform float noise;
uniform float noiseSize;
uniform float scratch;
uniform float scratchDensity;

const vec3 SEPIA_RGB = vec3(112.0 / 255.0, 66.0 / 255.0, 20.0 / 255.0);

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.11369));
  p += dot(p, p + 19.19);
  return fract(p.x * p.y);
}

vec2 rotate(vec2 p) {
  return mat2(0.956304756, -0.292371705, 0.292371705, 0.956304756) * p;
}

float wave(float frequency, float phase) {
  return sign(sin(6.28318530718 * (time * frequency + phase)));
}

vec3 overlay(vec3 src, vec3 dst) {
  return mix(2.0 * src * dst, 1.0 - 2.0 * (1.0 - dst) * (1.0 - src), step(vec3(0.5), dst));
}

void main() {
  vec4 src = texture2D(uSampler, vTextureCoord);
  vec2 screen = outputFrame.xy + vTextureCoord * inputSize.xy;
  vec2 q = rotate(floor(screen / max(noiseSize, 0.0001)));
  float frame = floor(time * 48.0);

  float grain = wave(18.0 + 6.0 * (hash(q + 31.0) - 0.5), hash(q));
  grain += wave(29.0 + 8.0 * (hash(q + 53.0) - 0.5), hash(q.yx + 7.0));
  grain += wave(41.0 + 10.0 * (hash(q + 97.0) - 0.5), hash(q + 13.7));
  grain = grain / 3.0 * step(0.4, hash(q + vec2(37.0, 61.0) * frame));
  grain = sign(grain) * pow(abs(grain), 0.35);
  vec3 color = clamp(src.rgb + grain * mix(0.1, 0.18, hash(q + 211.0)) * noise, 0.0, 1.0);

  if (scratch > 0.0) {
    float spacing = mix(300.0, 60.0, scratchDensity);
    float column = floor(screen.x / spacing);
    float center = (column + hash(vec2(column, frame))) * spacing;
    float offset = abs(screen.x - center);
    float line = exp(-0.5 * offset * offset / 1.44);
    float flicker = 0.6 + 0.4 * hash(vec2(column + frame, 7.23));
    color = clamp(color + line * 0.25 * scratch * flicker, 0.0, 1.0);
  }

  if (sepia > 0.0) {
    vec3 gray = vec3((color.r + color.g + color.b) / 3.0);
    color = mix(gray, overlay(SEPIA_RGB, gray), sepia);
  }

  gl_FragColor = vec4(color, src.a);
}
`;

let filter = null;

export function oldFilmSettings(scene) {
  return { ...DEFAULTS, ...scene?.getFlag("dnd5e", "oldFilm") };
}

function advanceTime() {
  filter.uniforms.time = (filter.uniforms.time + (canvas.app.ticker.deltaMS / 1000)) % 1000;
}

export function removeOldFilm() {
  if ( !filter ) return;
  canvas.app.ticker.remove(advanceTime);
  const others = (canvas.stage.filters ?? []).filter(f => f !== filter);
  canvas.stage.filters = others.length ? others : null;
  if ( !others.length ) canvas.stage.filterArea = null;
  filter.destroy();
  filter = null;
}

// applied to the stage so it also covers fog of war
export function applyOldFilm() {
  const { enabled, ...uniforms } = oldFilmSettings(canvas.scene);
  if ( !enabled ) return removeOldFilm();
  if ( filter ) return void Object.assign(filter.uniforms, uniforms);
  filter = new PIXI.Filter(undefined, FRAGMENT, { ...uniforms, time: 0 });
  filter.resolution = canvas.app.renderer.resolution;
  canvas.stage.filterArea = canvas.app.renderer.screen;
  canvas.stage.filters = [...(canvas.stage.filters ?? []), filter];
  canvas.app.ticker.add(advanceTime);
}

function injectSceneConfig(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if ( !root || root.querySelector("[data-dnd5e-old-film]") ) return;
  const { createFormGroup, createCheckboxInput } = foundry.applications.fields;
  const settings = oldFilmSettings(app.document);

  const checkbox = createCheckboxInput({ name: "flags.dnd5e.oldFilm.enabled", value: settings.enabled });
  const toggleGroup = createFormGroup({ label: "DND5E.OldFilm.Enabled", input: checkbox, localize: true });

  const sliderGroups = Object.entries(SLIDERS).map(([key, { label, ...range }]) => {
    const slider = foundry.applications.elements.HTMLRangePickerElement.create({
      ...range, name: `flags.dnd5e.oldFilm.${key}`, value: settings[key]
    });
    return createFormGroup({ label, input: slider, localize: true });
  });

  const groups = [toggleGroup, ...sliderGroups];
  const toggleSliders = () => {
    for ( const group of sliderGroups ) group.style.display = checkbox.checked ? "" : "none";
  };
  toggleSliders();
  checkbox.addEventListener("change", toggleSliders);

  const fieldset = document.createElement("fieldset");
  fieldset.dataset.dnd5eOldFilm = "";
  const legend = document.createElement("legend");
  legend.textContent = game.i18n.localize("DND5E.OldFilm.Title");
  fieldset.append(legend, ...groups);

  const tab = root.querySelector('.tab[data-tab="misc"], [data-application-part="misc"]')
    ?? [...root.querySelectorAll(".tab[data-tab]")].at(-1);
  tab?.append(fieldset);
}

export function registerOldFilmHooks() {
  Hooks.on("canvasReady", applyOldFilm);
  Hooks.on("canvasTearDown", removeOldFilm);
  Hooks.on("updateScene", scene => {
    if ( scene.id === canvas.scene?.id ) applyOldFilm();
  });
  Hooks.on("renderSceneConfig", injectSceneConfig);
}
