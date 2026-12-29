export const DURABILITY = ["intact", "damaged", "broken", "shattered"];
export const FAMILIES = ["bladed", "clubbing", "missile"];

export function penaltyFor(state) {
  return { damaged: 1, broken: 2 }[state] ?? 0;
}

export function degrade(state="intact", stages=1) {
  const index = Math.max(0, DURABILITY.indexOf(state));
  return DURABILITY[Math.min(DURABILITY.length - 1, index + stages)];
}

export function fumbleWeapon({ state="intact", strain=0, fragile=false, sturdy=false }) {
  if ( state === "shattered" ) return { state, strain };
  if ( sturdy && !strain ) return { state, strain: 1 };
  if ( fragile && (state !== "broken") ) return { state: "broken", strain: 0 };
  return { state: degrade(state), strain: 0 };
}

export function wearGarb({ state="intact", strain=0, sturdy=false, stages=1 }) {
  if ( !sturdy ) return { state: degrade(state, stages), strain: 0 };
  const total = strain + stages;
  return { state: degrade(state, Math.floor(total / 2)), strain: total % 2 };
}

export function armorReduction({ state, armor=0, shield=0, dex=0, isShield=false }) {
  const penalty = penaltyFor(state);
  if ( state === "shattered" ) return 0;
  if ( isShield ) return Math.min(shield, penalty);
  const lostDex = state === "broken" ? Math.max(0, dex) : 0;
  return armor ? penalty + lostDex : 0;
}

export function garbSpeed(garbs, type) {
  const largest = key => Math.max(0, ...garbs
    .filter(({ properties }) => properties.has(key === "light" ? "lit" : "bur"))
    .map(garb => garb[key])
    .filter(speed => speed && (!speed.mode || (speed.mode === type)))
    .map(speed => speed.value));
  return largest("light") - largest("burdensome");
}

export function fallbackCostFactor(walk, change) {
  const speed = walk / 2;
  return speed + change > 0 ? speed / (speed + change) : Infinity;
}

export function isMaximumDamage(rolls) {
  const dice = rolls.flatMap(roll => roll.dice);
  return !!dice.length && dice.every(die => die.results.filter(r => r.active).every(r => r.result === die.faces));
}

export function longRange(long, attackerElevation, targetElevation) {
  return long + (Math.trunc((attackerElevation - targetElevation) / 10) * 5);
}
