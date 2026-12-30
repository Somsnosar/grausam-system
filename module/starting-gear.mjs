const MAX_DEPTH = 3;

async function containedItems(advancement, containerId, uuid, depth = 1) {
  if ( depth > MAX_DEPTH ) return [];
  const source = await fromUuid(uuid);
  const contents = await source?.system?.contents;
  if ( !contents ) return [];
  const origin = `${advancement.item.id}.${advancement.id}`;
  const root = advancement.item.getFlag("dnd5e", "advancementRoot") ?? origin;
  const items = [];
  for ( const doc of contents ) {
    const data = game.items.fromCompendium(doc, { clearSort: false, keepId: false, clearOwnership: false });
    data._id = foundry.utils.randomID();
    foundry.utils.mergeObject(data, {
      "system.container": containerId,
      "flags.dnd5e.sourceId": doc.uuid,
      "flags.dnd5e.advancementOrigin": origin,
      "flags.dnd5e.advancementRoot": root
    });
    items.push(data, ...await containedItems(advancement, data._id, doc.uuid, depth + 1));
  }
  return items;
}

export function registerStartingGearHooks({ ItemGrantAdvancement }) {
  const apply = ItemGrantAdvancement.prototype.apply;
  ItemGrantAdvancement.prototype.apply = async function(level, data, options) {
    const updates = await apply.call(this, level, data, options);
    const path = this.storagePath(level);
    const granted = updates?.[path];
    if ( !granted ) return updates;
    const contents = [];
    for ( const [id, uuid] of Object.entries(granted) ) contents.push(...await containedItems(this, id, uuid));
    if ( !contents.length ) return updates;
    this.actor.updateSource({ items: contents });
    const stored = Object.fromEntries(contents.map(item => [`${path}.${item._id}`, item.flags.dnd5e.sourceId]));
    this.updateSource(stored);
    return updates;
  };
}
