// Seeded random numbers for Ember Ridge Rally.
// The race itself uses Math.random for ambience, but every staged screenshot
// (see shots.js) runs from a seeded generator so the same seed always draws
// the same frame.

/** Mulberry32: a small deterministic PRNG seeded by one integer. */
export function createSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick a value in [min, max) from a random function. */
export function randomRange(random, min, max) {
  return min + random() * (max - min);
}

/** Pick one element of an array from a random function. */
export function randomPick(random, items) {
  return items[Math.floor(random() * items.length)];
}
