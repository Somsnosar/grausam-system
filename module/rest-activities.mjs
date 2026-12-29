const providers = [];

export function registerRestActivity(provider) {
  providers.push(provider);
}

async function offerRestActivities(actor) {
  const activities = providers.flatMap(provider => provider(actor));
  if ( !activities.length ) return false;
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: game.i18n.localize("DND5E.RestActivity.Title") },
    content: `<p>${game.i18n.format("DND5E.RestActivity.Prompt", { name: actor.name })}</p>`,
    buttons: [
      ...activities.map(({ label }, index) => ({ action: `${index}`, label })),
      { action: "rest", label: game.i18n.localize("DND5E.RestActivity.None") }
    ],
    rejectClose: false
  });
  return (await activities[choice]?.run()) === true;
}

function onPreRestCompleted(actor, result, config) {
  if ( !config.forgoBenefits ) return;
  Object.assign(result, { updateData: {}, updateItems: [], deleteItems: [], rolls: [], dhp: 0, dhd: 0 });
  result.deltas = { hitPoints: 0, hitDice: 0 };
  ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `<p>${game.i18n.format("DND5E.RestActivity.Forgone", { name: actor.name })}</p>`
  });
}

export function registerRestHooks() {
  const actorClass = CONFIG.Actor.documentClass.prototype;
  const { _rest } = actorClass;
  actorClass._rest = async function(config, result) {
    if ( (config.type === "long") && (await offerRestActivities(this)) ) config.forgoBenefits = true;
    return _rest.call(this, config, result);
  };
  Hooks.on("dnd5e.preRestCompleted", onPreRestCompleted);
}
