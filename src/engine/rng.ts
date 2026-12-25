/**
 * Deterministic FNV-1a 32-bit string hash and mulberry32 PRNG.
 * Pure functions with zero Math.random() or Date.now() usage.
 */

export function hashSeed(seed: string): number {
  const normalized = seed.trim() || 'crown-and-palisade';
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i++) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const unsigned = hash >>> 0;
  return unsigned === 0 ? 0x9e3779b9 : unsigned;
}

export function nextRandom(rngState: number): { value: number; nextState: number } {
  let state = (rngState + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState: state };
}

export function randInt(
  rngState: number,
  min: number,
  max: number
): { value: number; nextState: number } {
  const lo = Math.ceil(min);
  const hi = Math.floor(max);
  if (hi <= lo) {
    const { nextState } = nextRandom(rngState);
    return { value: lo, nextState };
  }
  const { value, nextState } = nextRandom(rngState);
  return {
    value: lo + Math.floor(value * (hi - lo + 1)),
    nextState,
  };
}

export function pickWeighted<T>(
  rngState: number,
  items: readonly { item: T; weight: number }[]
): { value: T; nextState: number } {
  const totalWeight = items.reduce((acc, entry) => acc + Math.max(0, entry.weight), 0);
  if (totalWeight <= 0) {
    const { nextState } = nextRandom(rngState);
    return { value: items[0].item, nextState };
  }
  const { value, nextState } = nextRandom(rngState);
  let threshold = value * totalWeight;
  for (const entry of items) {
    threshold -= Math.max(0, entry.weight);
    if (threshold <= 0) {
      return { value: entry.item, nextState };
    }
  }
  return { value: items[items.length - 1].item, nextState };
}
