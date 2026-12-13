// insight rules: pure functions, no foundry imports

/** obscurity dc of a creature: 10 + half its level or cr, rounded down */
export function obscurityDC(levelOrCR) {
  return 10 + Math.floor(Math.max(0, levelOrCR ?? 0) / 2);
}

/** disadvantage when the dc is 10 or more above insight */
export function insightDisadvantage(insight, dc) {
  return (dc - insight) >= 10;
}

/** passive insight: 10 + insight, minus 5 with disadvantage */
export function passiveInsight(insight, dc) {
  return 10 + insight - (insightDisadvantage(insight, dc) ? 5 : 0);
}

/** perceived when a total meets or beats the dc */
export function isPerceived(total, dc) {
  return total >= dc;
}

/** a reveal source perceives a target when its passive insight meets the dc */
export function sourcePerceives(source, dc) {
  return isPerceived(passiveInsight(source.insight, dc), dc);
}

/** shapes of every source that reveals a target with this dc */
export function revealingShapes(sources, dc) {
  return sources.filter(source => sourcePerceives(source, dc)).map(source => source.shape);
}
