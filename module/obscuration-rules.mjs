export const BRIGHT = 0;
export const DIM = 1;
export const DARK = 2;

export const FOG_LEVELS = { thin: 1, thick: 2 };

export function seenLighting({ light, magical=false }, senses={}, distance=Infinity) {
  const inRange = sense => (senses[sense] ?? 0) >= distance;
  if ( inRange("truesight") ) return BRIGHT;
  if ( inRange("darkvision") && (light === DARK) && !magical ) return DIM;
  return light;
}

export function obscurationLevel({ lighting, fog=0, senses={}, distance=Infinity }) {
  if ( (senses.blindsight ?? 0) >= distance ) return 0;
  return Math.max(seenLighting(lighting, senses, distance), fog);
}

export function obscurationBonus(level, { half=2, threeQuarters=5 }={}) {
  return [0, half, threeQuarters][level] ?? 0;
}

export function extraCover(existing, bonus) {
  return Math.max(0, bonus - existing);
}

export function brightestSample(samples) {
  return samples.reduce((best, sample) => sample.light < best.light ? sample : best);
}
