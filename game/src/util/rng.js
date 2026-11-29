// A seeded pseudo-random generator (mulberry32): the same seed always gives the same scene,
// which is what makes the screenshot scenes repeatable. It also offers a small helper API
// (range, pick, sign) so no game code has to write the arithmetic itself.

export function createRandom(seed) {
  let a = seed | 0;
  const random = function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  random.range = function range(low, high) {
    return low + random() * (high - low);
  };
  random.int = function integer(low, high) {
    return Math.floor(random.range(low, high + 1));
  };
  random.pick = function pick(list) {
    return list[Math.floor(random() * list.length)];
  };
  random.sign = function sign() {
    return random() < 0.5 ? -1 : 1;
  };
  random.chance = function chance(probability) {
    return random() < probability;
  };
  return random;
}

/** A hash of a string into a 32-bit seed, so a piece name always gets the same texture. */
export function hashString(text) {
  let h = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    h ^= text.charCodeAt(index);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
