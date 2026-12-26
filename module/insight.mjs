export const INSIGHT_DC = 0;

export function canPerceive(insight, dc, reduction = 0) {
  return insight > dc - reduction;
}

export function revealingShapes(sources, dc) {
  return sources.filter(source => canPerceive(source.insight, dc, source.reduction)).map(source => source.shape);
}
