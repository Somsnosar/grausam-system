const center = rect => ({ x: rect.x + (rect.w / 2), y: rect.y + (rect.h / 2) });

export function segmentHits(a, b, rect) {
  let enter = 0;
  let exit = 1;
  for ( const [axis, size] of [["x", "w"], ["y", "h"], ["z", "d"]] ) {
    if ( rect[size] === undefined ) continue;
    const delta = b[axis] - a[axis];
    const min = rect[axis];
    const max = rect[axis] + rect[size];
    if ( delta === 0 ) {
      if ( (a[axis] < min) || (a[axis] > max) ) return false;
      continue;
    }
    const [near, far] = [(min - a[axis]) / delta, (max - a[axis]) / delta].sort((p, q) => p - q);
    enter = Math.max(enter, near);
    exit = Math.min(exit, far);
  }
  return enter <= exit;
}

export function areOpposite(first, second, target) {
  const a = center(first);
  const b = center(second);
  const spans = (axis, other, size, otherSize) => {
    const min = target[axis];
    const max = target[axis] + target[size];
    const sides = ((a[axis] <= min) && (b[axis] >= max)) || ((b[axis] <= min) && (a[axis] >= max));
    if ( !sides ) return false;
    return [min, max].every(edge => {
      const at = a[other] + ((b[other] - a[other]) * ((edge - a[axis]) / (b[axis] - a[axis])));
      return (at >= target[other]) && (at <= target[other] + target[otherSize]);
    });
  };
  return spans("x", "y", "w", "h") || spans("y", "x", "h", "w");
}

export function reachDistance(a, b, gridSize, gridDistance) {
  const gap = (axis, size) => Math.max(0, b[axis] - (a[axis] + a[size]), a[axis] - (b[axis] + b[size]));
  return ((Math.max(gap("x", "w"), gap("y", "h")) / gridSize) * gridDistance) + gridDistance;
}

export function isSurrounding({ attacker, allies, target }) {
  if ( target.w !== target.h ) return false;
  if ( !allies.some(ally => areOpposite(attacker, ally, target)) ) return false;
  const smallest = Math.min(attacker.size, ...allies.map(ally => ally.size));
  return allies.length >= 1 + Math.max(0, target.size - smallest);
}

export function hasHighGround({ attackerElevation, targetElevation, distance, normalRange }) {
  return ((attackerElevation - targetElevation) >= 5) && (distance <= normalRange);
}

export function isShielded(origin, target, others) {
  const end = { ...center(target), z: target.z + (target.d / 2) };
  const contains = rect => (origin.x >= rect.x) && (origin.x <= rect.x + rect.w)
    && (origin.y >= rect.y) && (origin.y <= rect.y + rect.h);
  return others.some(rect => !contains(rect) && segmentHits(origin, end, rect));
}
