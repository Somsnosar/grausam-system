const AUTO_FAIL = ["paralyzed", "petrified", "stunned", "unconscious"];
const TARGET_ADVANTAGE = ["blinded", "paralyzed", "petrified", "restrained", "stunned", "unconscious"];
const ATTACKER_DISADVANTAGE = ["blinded", "frightened", "poisoned", "prone", "restrained"];
const HELPLESS_CRITICAL = ["paralyzed", "unconscious"];

export function attackModifiers({ attacker, target=new Set(), adjacent=false, attackerSeen=false, targetSeen=false }) {
  let advantage = TARGET_ADVANTAGE.some(status => target.has(status));
  let disadvantage = ATTACKER_DISADVANTAGE.some(status => attacker.has(status));
  if ( attacker.has("invisible") && !attackerSeen ) advantage = true;
  if ( target.has("invisible") && !targetSeen ) disadvantage = true;
  if ( target.has("prone") ) {
    if ( adjacent ) advantage = true;
    else disadvantage = true;
  }
  return { advantage, disadvantage };
}

export function failsSave(statuses, ability) {
  return ["str", "dex"].includes(ability) && AUTO_FAIL.some(status => statuses.has(status));
}

export function forcesCritical(statuses, adjacent) {
  return adjacent && HELPLESS_CRITICAL.some(status => statuses.has(status));
}

export function derivedConditions({ exhaustion=0, insanity=0, wounds=[] }) {
  const open = wounds.filter(wound => wound.treatment !== "mended");
  return {
    fatigued: (exhaustion > 0) || (insanity > 0),
    wounded: open.length > 0,
    infected: wounds.some(wound => !!wound.infection)
  };
}

export function isLockedByBroken({ type, featureType, activityType }) {
  if ( (type === "spell") || (activityType === "cast") ) return true;
  return (type === "feat") && ["class", "race"].includes(featureType);
}

const DESCRIPTIONS = {
  blinded: [
    "A blinded creature can't see and automatically fails any ability check that requires sight.",
    "Attack rolls against the creature have advantage, and the creature's attack rolls have disadvantage."
  ],
  charmed: [
    "A charmed creature can't attack the charmer or target the charmer with harmful abilities or magical effects.",
    "The charmer has advantage on any ability check to interact socially with the creature."
  ],
  deafened: [
    "A deafened creature can't hear and automatically fails any ability check that requires hearing."
  ],
  frightened: [
    "A frightened creature has disadvantage on ability checks and attack rolls while the source of its fear is within line of sight.",
    "The creature can't willingly move closer to the source of its fear."
  ],
  grappled: [
    "A grappled creature's speed becomes 0, and it can't benefit from any bonus to its speed.",
    "The condition ends if the grappler is incapacitated.",
    "The condition also ends if an effect removes the grappled creature from the reach of the grappler or grappling effect, such as when a creature is hurled away by the thunderwave spell."
  ],
  incapacitated: [
    "An incapacitated creature can't take actions or reactions."
  ],
  invisible: [
    "An invisible creature is impossible to see without the aid of magic or a special sense. For the purpose of hiding, the creature is heavily obscured. The creature's location can be detected by any noise it makes or any tracks it leaves.",
    "Attack rolls against the creature have disadvantage, and the creature's attack rolls have advantage."
  ],
  paralyzed: [
    "A paralyzed creature is incapacitated and can't move or speak.",
    "The creature automatically fails Strength and Dexterity saving throws.",
    "Attack rolls against the creature have advantage.",
    "Any attack that hits the creature is a critical hit if the attacker is within 5 feet of the creature."
  ],
  petrified: [
    "A petrified creature is transformed, along with any nonmagical object it is wearing or carrying, into a solid inanimate substance (usually stone). Its weight increases by a factor of ten, and it ceases aging.",
    "The creature is incapacitated, can't move or speak, and is unaware of its surroundings.",
    "Attack rolls against the creature have advantage.",
    "The creature automatically fails Strength and Dexterity saving throws.",
    "The creature has resistance to all damage.",
    "The creature is immune to poison and disease, although a poison or disease already in its system is suspended, not neutralized."
  ],
  poisoned: [
    "A poisoned creature is affected by a poison. The effects of poisons can be found in the 'Poisons' section."
  ],
  prone: [
    "A prone creature's only movement option is to crawl, unless it stands up and thereby ends the condition.",
    "The creature has disadvantage on attack rolls.",
    "An attack roll against the creature has advantage if the attacker is within 5 feet of the creature. Otherwise, the attack roll has disadvantage."
  ],
  restrained: [
    "A restrained creature's speed becomes 0, and it can't benefit from any bonus to its speed.",
    "Attack rolls against the creature have advantage, and the creature's attack rolls have disadvantage.",
    "The creature has disadvantage on Dexterity saving throws."
  ],
  stunned: [
    "A stunned creature is incapacitated, can't move, and can speak only falteringly.",
    "The creature automatically fails Strength and Dexterity saving throws.",
    "Attack rolls against the creature have advantage."
  ],
  unconscious: [
    "An unconscious creature is incapacitated, can't move or speak, and is unaware of its surroundings.",
    "The creature drops whatever it's holding and falls prone.",
    "The creature automatically fails Strength and Dexterity saving throws.",
    "Attack rolls against the creature have advantage.",
    "Any attack that hits the creature is a critical hit if the attacker is within 5 feet of the creature."
  ],
  surprised: [
    "A surprised creature can't move or take actions or reactions, and has disadvantage on initiative rolls."
  ],
  skinned: [
    "A significant amount of a skinned creature's skin or hide has been scraped or sliced off.",
    "On the start of each of the creature's turns, it will consume one of its hit die, and take slashing damage equal to the value rolled.",
    "If the creature begins its turn with no hit die, the creature is stunned until the start of its next turn."
  ],
  fatigued: [
    "A fatigued creature is affected by a fatigue, such as exhaustion or insanity.",
    "The effects of fatigues can be found in the 'Insanity and Exhaustion' section."
  ],
  wounded: [
    "A wounded creature is affected by any sort of wound.",
    "The effects of wounds can be found in the 'Wounds and Infections' section."
  ],
  infected: [
    "An infected creature is affected by an infection or an infected wound.",
    "The effects of infections can be found in the 'Wounds and Infections' section."
  ],
  diseased: [
    "A diseased creature is affected by a disease.",
    "The effects of diseases can be found in the 'Disease' section."
  ],
  broken: [
    "A broken creature's venous system has been mortally damaged, leaving their humors stagnant and rotting.",
    "The creature cannot cast spells, utilize cursed items, or benefit from features (such as those gained from races or classes)."
  ]
};

export const CONDITION_JOURNAL_ID = "grausamcondition";

const pageId = status => `cond${status}`.padEnd(16, "0").slice(0, 16);

export const CONDITION_PAGES = Object.entries(DESCRIPTIONS).map(([status, paragraphs], index) => ({
  status,
  _id: pageId(status),
  name: `${status[0].toUpperCase()}${status.slice(1)}`,
  type: "rule",
  sort: (index + 1) * 100000,
  text: { content: paragraphs.map(paragraph => `<p>${paragraph}</p>`).join("") },
  system: { type: "rule" }
}));

export function conditionJournalData() {
  return {
    _id: CONDITION_JOURNAL_ID,
    name: "Conditions",
    pages: CONDITION_PAGES.map(({ status, ...page }) => page)
  };
}
