export const LIMBS = [
  { id: "leftArm", type: "arm" },
  { id: "rightArm", type: "arm" },
  { id: "leftLeg", type: "leg" },
  { id: "rightLeg", type: "leg" }
];

export const TENDING_DC = 13;

export function lostLimbs(state={}) {
  return LIMBS.filter(({ id }) => ["dismembered", "tended"].includes(state[id]));
}

export function untendedLimbs(state={}) {
  return LIMBS.filter(({ id }) => state[id] === "dismembered");
}

export function hitPointPenalty(max, state) {
  return lostLimbs(state).length * Math.floor(max / 4);
}

export function speedMultiplier(state) {
  const legs = lostLimbs(state).filter(limb => limb.type === "leg").length;
  return Math.max(0, 1 - (legs * 0.5));
}

export function blockingLimbs(state, legProficient) {
  if ( untendedLimbs(state).length ) return [];
  const lost = lostLimbs(state);
  return LIMBS.filter(limb => !lost.includes(limb) && ((limb.type === "arm") || legProficient));
}

export function dropOutcome({ state, cause, amount=0, max=0 }) {
  if ( (cause === "attack") && (max > 0) && (amount >= max * 2) ) return { outcome: "dead", reason: "massive" };
  if ( untendedLimbs(state).length ) return { outcome: "dead", reason: "dismembered" };
  if ( cause === "attack" ) return { outcome: "block" };
  if ( cause === "save" ) return { outcome: "dying" };
  return { outcome: "dead", reason: "other" };
}

export function downedDamage({ amount, max, critical, failures=0 }) {
  if ( amount >= max ) return { dead: true, failures: 3 };
  const total = Math.min(3, failures + (critical ? 2 : 1));
  return { dead: total >= 3, failures: total };
}
