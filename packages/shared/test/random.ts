/** A small seeded generator, so a failing case can be repeated. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (low: number, high: number) => low + next() * (high - low);
  const whole = (low: number, high: number) =>
    Math.floor(between(low, high + 1));
  const pick = <T>(list: readonly T[]): T => list[whole(0, list.length - 1)];
  const chance = (p: number) => next() < p;
  return { next, between, whole, pick, chance };
}

export type Random = ReturnType<typeof seeded>;

/** How many random cases to try. `FAULTLINE_CASES=5000 npm test` runs more. */
export const CASES = Number(process.env.FAULTLINE_CASES ?? 300);
