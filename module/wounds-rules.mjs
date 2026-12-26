export const INFECTIONS = [
  { id: "fleshorror" },
  { id: "lamprey" },
  { id: "oculera", status: "blinded" },
  { id: "otolera", status: "deafened" },
  { id: "meatBloom" },
  { id: "hunger" },
  { id: "boneSpurs" },
  { id: "goreFountain" },
  { id: "slug" },
  { id: "lunesKiss", instant: true }
];

export function createWound(id, { source="", infection=null }={}) {
  return { id, source, infection, treatment: "untreated" };
}

export function hasInfection(wounds, infection) {
  return wounds.some(wound => wound.infection === infection);
}

export function countWounds(wounds) {
  const open = wounds.filter(wound => wound.treatment !== "mended");
  return {
    count: open.length,
    untreated: open.filter(wound => wound.treatment === "untreated").length,
    treated: open.filter(wound => wound.treatment === "treated").length,
    infected: wounds.filter(wound => wound.infection).length
  };
}

export function penaltyPerWound(wounds, bonus=0) {
  return (hasInfection(wounds, "goreFountain") ? 8 : 5) + bonus;
}

export function totalPenalty(wounds, bonus=0) {
  return countWounds(wounds).count * penaltyPerWound(wounds, bonus);
}

export function treatmentDC(wounds) {
  return 11 + countWounds(wounds).untreated;
}

export function isWoundingDamage(amount, max, fraction=0.5) {
  return (amount > 0) && (max > 0) && (amount >= max * fraction);
}

export function updateWound(wounds, id, changes) {
  return wounds
    .map(wound => wound.id === id ? { ...wound, ...changes } : wound)
    .filter(wound => (wound.treatment !== "mended") || wound.infection);
}

export async function restWounds(wounds, { longRest, roll }) {
  const next = wounds
    .filter(wound => !longRest || (wound.treatment !== "treated") || wound.infection)
    .map(wound => ({ ...wound, treatment: longRest && (wound.treatment === "treated") ? "mended" : wound.treatment }));
  const results = [];
  for ( const wound of next ) {
    if ( (wound.treatment !== "untreated") || wound.infection ) continue;
    const check = await roll("1d20");
    if ( check > 10 ) {
      results.push({ check });
      continue;
    }
    const infection = INFECTIONS[await roll("1d10") - 1];
    results.push({ check, infection: infection.id });
    if ( !infection.instant ) wound.infection = infection.id;
    else for ( const other of next ) {
      if ( other.treatment === "untreated" ) other.treatment = "treated";
    }
  }
  return { wounds: next, results };
}
