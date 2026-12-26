export function lightRevealSources(insight) {
  const sources = [];
  for ( const light of canvas.lighting.placeables ) {
    if ( !light.document.getFlag("dnd5e", "reveals") || !light.lightSource?.active ) continue;
    const reduction = light.document.getFlag("dnd5e", "insightReduction") ?? 0;
    sources.push({ insight, reduction, shape: light.lightSource.shape });
  }
  return sources;
}

function injectLightConfig(app, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  if ( !root || root.querySelector("[data-dnd5e-reveals]") ) return;
  const { createFormGroup, createCheckboxInput, createNumberInput } = foundry.applications.fields;
  const doc = app.document;

  const checkbox = createCheckboxInput({ name: "flags.dnd5e.reveals", value: !!doc.getFlag("dnd5e", "reveals") });
  const checkboxGroup = createFormGroup({ label: "DND5E.Obscurity.Reveals", input: checkbox, localize: true });

  const number = createNumberInput({
    name: "flags.dnd5e.insightReduction", value: doc.getFlag("dnd5e", "insightReduction"), step: 1
  });
  number.placeholder = "0";
  const numberGroup = createFormGroup({ label: "DND5E.Obscurity.Insight", input: number, localize: true });

  for ( const group of [checkboxGroup, numberGroup] ) group.dataset.dnd5eReveals = "";
  const toggle = () => numberGroup.style.display = checkbox.checked ? "" : "none";
  toggle();
  checkbox.addEventListener("change", toggle);

  const visionGroup = root.querySelector('[name="vision"]')?.closest(".form-group");
  if ( visionGroup ) visionGroup.after(checkboxGroup);
  else (root.querySelector('.tab[data-tab="advanced"]') ?? root).append(checkboxGroup);
  checkboxGroup.after(numberGroup);
}

export function registerRevealingLightHooks() {
  Hooks.on("renderAmbientLightConfig", injectLightConfig);
}
