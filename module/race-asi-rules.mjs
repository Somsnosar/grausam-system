export const CORE_ABILITIES = ["str", "dex", "con", "int", "wis", "cha"];

const ASI_ITEM_TYPES = ["class", "race"];

export function raceAsi(actor) {
  const sources = actor?.items?.filter(item => item.flags?.dnd5e?.asi) ?? [];
  if ( !sources.length ) return null;
  const abilities = sources.map(item => item.flags.dnd5e.asi.abilities).find(list => list?.length) ?? [];
  const bonus = sources.map(item => item.flags.dnd5e.asi.bonus).find(Boolean);
  return { abilities, bonus };
}

export function restrictsAsi(item) {
  return ASI_ITEM_TYPES.includes(item.type);
}

export function canImproveForRace(asi, ability) {
  if ( !asi?.abilities?.length || !CORE_ABILITIES.includes(ability) ) return true;
  return asi.abilities.includes(ability);
}

export function hasTakenAsi(actor, current) {
  return actor.itemTypes.class.some(item => (item.advancement?.byType?.AbilityScoreImprovement ?? []).some(adv =>
    (adv.id !== current.id) && (adv.value?.type === "asi") && !foundry.utils.isEmpty(adv.value.assignments)
  ));
}

export function withRaceBonus(asi, assignments) {
  const merged = { ...assignments };
  for ( const [key, amount] of Object.entries(asi.bonus ?? {}) ) merged[key] = (merged[key] ?? 0) + amount;
  return merged;
}
