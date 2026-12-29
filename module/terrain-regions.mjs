const RUNNING_WATER = "dnd5e.runningWater";
const SUBMERSION = "dnd5e.submersion";
const PUSH_FEET = 10;
const DASH_DC = 13;
const COVER = { half: "coverHalf", threeQuarters: "coverThreeQuarters", total: "coverTotal" };
const DIRECTIONS = {
  n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0], nw: [-1, -1]
};
const busy = new Set();

function post(actor, key, data) {
  return ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format(`DND5E.Terrain.${key}`, data)}</p>`
  });
}

export function pushOffset(direction, gridSize, gridDistance) {
  const [x, y] = DIRECTIONS[direction] ?? [0, 0];
  const pixels = (PUSH_FEET / gridDistance) * gridSize;
  return { x: x * pixels, y: y * pixels };
}

async function resistCurrent(event) {
  const { token } = event.data;
  if ( !event.user.isSelf || !token.actor || busy.has(token.uuid) ) return;
  busy.add(token.uuid);
  try {
    const { dc, direction } = this;
    const rolls = await token.actor.rollSkill({ skill: "ath", target: dc });
    if ( !rolls?.length || (rolls[0].total >= dc) ) return;
    await token.actor.toggleStatusEffect("prone", { active: true });
    const { size, distance } = token.parent.grid;
    const offset = pushOffset(direction, size, distance);
    await token.update({ x: token.x + offset.x, y: token.y + offset.y });
    await post(token.actor, "Swept", { name: token.name });
  } finally {
    // the push is itself a move, so ignore events that trail it
    setTimeout(() => busy.delete(token.uuid), 1000);
  }
}

async function submerge(event) {
  const { token } = event.data;
  const { actor } = token;
  const status = COVER[this.depth];
  if ( !event.user.isSelf || !actor || !status ) return;
  if ( this.bog ) await post(actor, "Dash", { name: token.name, dc: DASH_DC });
  if ( actor.statuses.has(status) ) return;
  await actor.toggleStatusEffect(status, { active: true });
  await actor.setFlag("dnd5e", "submersion", status);
}

async function surface(event) {
  const { actor } = event.data.token;
  const status = actor?.flags.dnd5e?.submersion;
  if ( !event.user.isSelf || !status ) return;
  await actor.toggleStatusEffect(status, { active: false });
  await actor.unsetFlag("dnd5e", "submersion");
}

export function registerTerrainRegions() {
  const { BooleanField, NumberField, StringField } = foundry.data.fields;
  const Base = foundry.data.regionBehaviors.RegionBehaviorType;
  const choices = (keys, prefix) => Object.fromEntries(keys.map(key => [key, `DND5E.Terrain.${prefix}.${key}`]));

  class RunningWaterRegionBehaviorType extends Base {
    static defineSchema() {
      return {
        dc: new NumberField({ required: true, integer: true, min: 0, initial: 10, label: "DND5E.Terrain.DC" }),
        direction: new StringField({
          required: true, blank: false, initial: "s", label: "DND5E.Terrain.Flow",
          choices: choices(Object.keys(DIRECTIONS), "Direction")
        })
      };
    }

    static events = {
      [CONST.REGION_EVENTS.TOKEN_MOVE_IN]: resistCurrent,
      [CONST.REGION_EVENTS.TOKEN_MOVE_WITHIN]: resistCurrent
    };
  }

  class SubmersionRegionBehaviorType extends Base {
    static defineSchema() {
      return {
        depth: new StringField({
          required: true, blank: false, initial: "half", label: "DND5E.Terrain.Depth",
          choices: choices(Object.keys(COVER), "Cover")
        }),
        bog: new BooleanField({ label: "DND5E.Terrain.Bog" })
      };
    }

    static events = {
      [CONST.REGION_EVENTS.TOKEN_ENTER]: submerge,
      [CONST.REGION_EVENTS.TOKEN_EXIT]: surface
    };
  }

  CONFIG.RegionBehavior.dataModels[RUNNING_WATER] = RunningWaterRegionBehaviorType;
  CONFIG.RegionBehavior.dataModels[SUBMERSION] = SubmersionRegionBehaviorType;
  CONFIG.RegionBehavior.typeIcons[RUNNING_WATER] = "fa-solid fa-water";
  CONFIG.RegionBehavior.typeIcons[SUBMERSION] = "fa-solid fa-person-drowning";
}
