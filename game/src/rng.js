/**
 * Deterministic seeded PRNG (Mulberry32) and seed helpers.
 */

export function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (input >>> 0) || 1;
  }
  const str = String(input ?? 'larkwater');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

export function createRng(seedValue) {
  let state = hashSeed(seedValue);

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function range(min, max) {
    return min + (max - min) * next();
  }

  function int(min, max) {
    return Math.floor(range(min, max + 1));
  }

  function pick(items) {
    if (!items || items.length === 0) return null;
    return items[Math.floor(next() * items.length)];
  }

  function weightedPick(items, weightFn) {
    let total = 0;
    for (const item of items) total += Math.max(0, weightFn(item));
    if (total <= 0) return items[0] ?? null;
    let roll = next() * total;
    for (const item of items) {
      roll -= Math.max(0, weightFn(item));
      if (roll <= 0) return item;
    }
    return items[items.length - 1] ?? null;
  }

  return {
    next,
    range,
    int,
    pick,
    weightedPick,
    getState: () => state,
  };
}
