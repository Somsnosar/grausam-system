export const MAX_GRAMS = 50;

export const DOSES = { burn: 5, scatter: 25, consume: 10 };

export const BASIC_SUBSTANCES = [
  { id: "sulphur", name: "Sulphur", alignment: 2,
    notes: "Violently combustible, though inhibited by moisture. Must be let to dry fully." },
  { id: "agarwood", name: "Agarwood", alignment: -2,
    notes: "Intoxicating in small amounts, though deadly in higher amounts." },
  { id: "potash", name: "Pot Ash", alignment: 0, notes: "Thickening in a mixture, though benign in general." },
  { id: "frankincense", name: "Frankincense", alignment: 1,
    notes: "Favored by the angels and hated by evil beings." },
  { id: "quicksilver", name: "Quicksilver", alignment: -1,
    notes: "Highly toxic, does not mix well with most other substances." }
];

export function totalGrams(ingredients=[]) {
  return ingredients.reduce((total, { grams }) => total + grams, 0);
}

export function temperament(ingredients, substances) {
  const total = totalGrams(ingredients);
  if ( !total ) return null;
  let sum = 0;
  for ( const { substanceId, grams } of ingredients ) {
    const alignment = substances.find(s => s.id === substanceId)?.alignment;
    if ( !Number.isInteger(alignment) ) return null;
    sum += alignment * grams;
  }
  return sum / total;
}

export function temperamentOptions(value) {
  if ( value === null ) return [];
  return [...new Set([Math.floor(value), Math.ceil(value)])].map(n => n || 0);
}

export function canPrepare(ingredients) {
  const total = totalGrams(ingredients);
  return (total > 0) && (total <= MAX_GRAMS);
}

export function matchesSubstance(stack, substance) {
  return (stack.substanceId === substance.id)
    || (stack.name.trim().toLowerCase() === substance.name.trim().toLowerCase());
}

export function onHand(stacks, substance) {
  return stacks.filter(s => matchesSubstance(s, substance)).reduce((total, { quantity }) => total + quantity, 0);
}

export function missingIngredients(ingredients, substances, stacks) {
  return ingredients.map(({ substanceId, grams }) => {
    const substance = substances.find(s => s.id === substanceId);
    return { substanceId, grams: grams - (substance ? onHand(stacks, substance) : 0) };
  }).filter(missing => missing.grams > 0);
}

export function planConsumption(ingredients, substances, stacks) {
  if ( missingIngredients(ingredients, substances, stacks).length ) return null;
  const remaining = new Map(stacks.map(stack => [stack.id, stack.quantity]));
  for ( const { substanceId, grams } of ingredients ) {
    const substance = substances.find(s => s.id === substanceId);
    let needed = grams;
    for ( const stack of stacks.filter(s => matchesSubstance(s, substance)) ) {
      const taken = Math.min(needed, remaining.get(stack.id));
      remaining.set(stack.id, remaining.get(stack.id) - taken);
      needed -= taken;
    }
  }
  const changed = stacks.filter(stack => remaining.get(stack.id) !== stack.quantity);
  return {
    updates: changed.filter(s => remaining.get(s.id)).map(s => ({ _id: s.id, "system.quantity": remaining.get(s.id) })),
    deletes: changed.filter(s => !remaining.get(s.id)).map(s => s.id)
  };
}

export function substanceItemData({ id, name, notes }) {
  return {
    _id: `suff${id}`.padEnd(16, "0").slice(0, 16),
    name,
    type: "loot",
    img: "systems/dnd5e/icons/svg/items/loot.svg",
    system: {
      description: { value: `<p>${notes}</p>` },
      type: { value: "substance" },
      quantity: 10,
      weight: { value: 0.001, units: "kg" }
    },
    flags: { dnd5e: { substanceId: id } }
  };
}
