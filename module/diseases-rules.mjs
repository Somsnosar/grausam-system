const ENTRIES = [
  ["Bubonic Plague", "Those who contract the plague don't live long. When awakening from a long rest, roll two d4s. If the result of the first roll is more than 2, nothing happens. Otherwise, reduce your maximum health by the result of the second roll. This disease is incurable."],
  ["Leprosy", "Your flesh is dead, and has begun to decompose. When taking damage, roll a d12. If the result of that roll is a critical failure, roll a d4. If the result of that roll is a 1, lose your right arm; 2, lose your left arm; 3, lose your right leg; 4, lose your left leg."],
  ["Venals", "Venal imps prevent you from warding off spirits. Being under the effect of an egis or warding charm causes you to become blinded and deafened for 1 day."],
  ["Consumption", "Incessant coughing breaks down your lungs. When making an action, take 1 damage. This damage counts as attack damage."],
  ["Arthritis", "Your tendons are frail and weak. When making an attack, take 1d4 damage."],
  ["Dysentery", "You can't get your anus to close. Triple the resources you consume by traveling."],
  ["Syphilis", "Your body is rife with itchy sores and your eyewhites turn yellow. Reduce your charisma-based skill modifiers by double your proficiency bonus."],
  ["Tapeworm", "Your anal tapeworms enter a frenzy when feces passes through their cavern. Eating food causes you to gain an infected wound, per days worth of food eaten."],
  ["Tremors", "Your hands shake terribly. You cannot create suffumigations or medicines."],
  ["Healthy", "You don't feel any adverse effects."],
  ["Fire of St. Vikernes", "Bright red boils form across your body. When taking damage, a boil pops and deals damage equal to one of your hit-die to you and all creatures within 5ft of you."],
  ["Typhoid Fever", "Your flesh swells with a light redness and deathly heat. You gain a permanent level of exhaustion curable only after ridding yourself of typhoid fever."],
  ["The Morbs", "You feel a certain closeness to and intimacy with death. You automatically fail death saving throws."],
  ["Sleeping Sickness", "You fall into deep slumbers of which you cannot be woken up from. You cannot take short rests & you cannot be woken up in the middle of long rests. Additionally, if you are put to sleep, you cannot wake until 1 day has passed, regardless of the duration of the effect."],
  ["King's Evil", "Hard black scab-masses grow in clusters inside your neck. While mildly painful and grotesque at worst, this ail is viewed as a sign of rampant curse within a man, thus providing reason for execution. This disease is curable only by the touch of a legitimate monarch."],
  ["Water Elf's Plague", "Malicious elves cause your eyes and lungs to swell with water, as well as your nails to become black, a sign of foul magicks. You will occasionally (see occasional effects) suffer bouts of suffocation lasting 1d10 minutes."],
  ["Dancing Plague", "Mischievous imps force you to dance, even in the absence of music. You will occasionally break into dancing fits for 3d20 minutes. Whilst dancing, you are incapacitated."],
  ["Sweating Sickness", "You do not feel any adverse effects until 1d6 weeks after contracting the disease. At that time, you will be paralyzed and begin profusely sweating and seizing aggressively for 1 hour. If you take damage during this hour, you immediately die, otherwise you are cured of the sweating sickness."],
  ["The Flops", "Your muscles occasionally go limp when exerting them. When making an attack, roll a 1d2. If the result of that roll is a 1, your attack's bludgeoning, piercing, and slashing damage is reduced to 0."],
  ["Maggots", "When long resting, your maggots creep out of your body to spread their children. Any creature resting within 30ft of you will contract all of your diseases and infections."]
];

const slug = name => name.toLowerCase().replaceAll("'", "").replace(/[^a-z0-9]+/g, "-").replace(/-$/, "");

export const DISEASES = ENTRIES.map(([name, description]) => ({ name, description, identifier: slug(name) }));

export function diseaseItemData({ name, description, identifier }) {
  return {
    _id: `dis${identifier.replaceAll("-", "")}`.padEnd(16, "0").slice(0, 16),
    name,
    type: "feat",
    img: "systems/dnd5e/icons/svg/statuses/diseased.svg",
    system: { identifier, type: { value: "disease" }, description: { value: `<p>${description}</p>` } }
  };
}

export function isDisease(item) {
  return (item.type === "feat") && (item.system.type?.value === "disease");
}

export function hasDisease(items, disease) {
  const key = item => item.system.identifier || slug(item.name);
  return Array.from(items).some(item => isDisease(item) && (key(item) === key(disease)));
}

export function afflicted(items, identifier) {
  return Array.from(items).some(item => isDisease(item) && (item.system.identifier === identifier));
}

export const LEPROSY_LIMBS = { 1: "rightArm", 2: "leftArm", 3: "rightLeg", 4: "leftLeg" };
