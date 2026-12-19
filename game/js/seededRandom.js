// A tiny deterministic random number generator. The campaign, the weather fronts, the islands,
// the town and the showcase screens all draw from it, so a seed always rebuilds the same lagoon.

export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Mulberry32: 32 bits of state, a good enough spread for scenery and mission layouts. */
export function makeRandom(seed) {
  let state = (typeof seed === 'string' ? hashSeed(seed) : seed >>> 0) || 1;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  random.range = (low, high) => low + random() * (high - low);
  random.int = (low, high) => Math.floor(low + random() * (high - low + 1));
  random.pick = (list) => list[Math.floor(random() * list.length) % list.length];
  random.chance = (p) => random() < p;
  random.sign = () => (random() < 0.5 ? -1 : 1);
  return random;
}

/** A separate stream for a named subsystem, so adding a tree never moves a mission ring. */
export function streamFor(seed, name) {
  return makeRandom(`${seed}:${name}`);
}
