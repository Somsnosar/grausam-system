const STYLE = "chalkLines";

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 inputClamp;
uniform vec4 outputFrame;
uniform vec2 offset;
uniform float zoom;

float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.11369));
  p += dot(p, p + 19.19);
  return fract(p.x * p.y);
}

float value_noise(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = smoothstep(0.0, 1.0, fract(p));
  float top = mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x);
  float bottom = mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), f.x);
  return mix(top, bottom, f.y);
}

void main() {
  vec2 world = (outputFrame.xy + vTextureCoord * inputSize.xy - offset) / zoom;
  vec2 wobble = vec2(value_noise(world / 24.0), value_noise(world / 24.0 + 71.3)) - 0.5;
  wobble += 0.2 * (vec2(value_noise(world / 5.0 + 13.7), value_noise(world / 5.0 + 47.1)) - 0.5);
  vec2 coord = clamp(vTextureCoord + wobble * 2.0 * zoom * inputSize.zw, inputClamp.xy, inputClamp.zw);

  float grain = smoothstep(0.2, 0.6, value_noise(world / 2.0));
  float pressure = mix(0.6, 1.0, value_noise(world / 30.0 + 5.2));
  float coverage = mix(1.0, grain, clamp(zoom, 0.0, 1.0)) * pressure;
  gl_FragColor = texture2D(uSampler, coord) * coverage;
}
`;

let filter = null;

function createFilter() {
  const chalk = new PIXI.Filter(undefined, FRAGMENT, { offset: new Float32Array(2), zoom: 1 });
  chalk.resolution = canvas.app.renderer.resolution;
  chalk.apply = (system, input, output, clear) => {
    const { a, tx, ty } = canvas.stage.worldTransform;
    chalk.uniforms.zoom = a;
    chalk.uniforms.offset[0] = tx;
    chalk.uniforms.offset[1] = ty;
    system.applyFilter(chalk, input, output, clear);
  };
  return chalk;
}

export function applyChalkGrid() {
  const mesh = canvas.interface?.grid?.mesh;
  if ( !mesh ) return;
  const others = (mesh.filters ?? []).filter(f => f !== filter);
  if ( canvas.scene?.grid.style !== STYLE ) {
    mesh.filters = others.length ? others : null;
    return;
  }
  filter ??= createFilter();
  mesh.filterArea = canvas.app.renderer.screen;
  mesh.filters = [...others, filter];
}

function removeChalkGrid() {
  filter?.destroy();
  filter = null;
}

export function registerChalkGridHooks() {
  const { gridStyles } = CONFIG.Canvas;
  gridStyles[STYLE] = { ...gridStyles.solidLines, label: "DND5E.ChalkGrid" };
  Hooks.on("canvasReady", applyChalkGrid);
  Hooks.on("canvasTearDown", removeChalkGrid);
  Hooks.on("updateScene", scene => {
    if ( scene.id === canvas.scene?.id ) applyChalkGrid();
  });
}
