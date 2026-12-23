import type { Shaking } from './intensity.js';

/** Days a site is expected to be down, with its plausible range. */
export interface DaysDown {
  low: number;
  likely: number;
  high: number;
}

/**
 * Share of a site's full recovery time to expect at each intensity.
 *
 * A planning assumption, not a measurement. The Method page sets it against
 * outages that really happened. Values in between are read off a straight line.
 */
export const DAMAGE_STEPS: readonly { mmi: number; share: number }[] = [
  { mmi: 4.5, share: 0 },
  { mmi: 5, share: 0.02 },
  { mmi: 6, share: 0.1 },
  { mmi: 7, share: 0.35 },
  { mmi: 8, share: 0.7 },
  { mmi: 9, share: 1 },
];

export function damageShare(mmi: number): number {
  const steps = DAMAGE_STEPS;
  if (mmi <= steps[0].mmi) return 0;
  for (let i = 1; i < steps.length; i++) {
    const [a, b] = [steps[i - 1], steps[i]];
    if (mmi <= b.mmi) {
      return a.share + ((mmi - a.mmi) / (b.mmi - a.mmi)) * (b.share - a.share);
    }
  }
  return 1;
}

/**
 * Likely days down, and the days one standard deviation of shaking either way.
 *
 * Whole days, because the estimate is no finer than that. Rounding here and
 * nowhere else means the days on screen are the ones the loss is worked out for.
 */
export function daysDown(recoverDays: number, shaking: Shaking): DaysDown {
  const at = (mmi: number) => Math.round(recoverDays * damageShare(mmi));
  return {
    low: at(shaking.mmi - shaking.sigma),
    likely: at(shaking.mmi),
    high: at(shaking.mmi + shaking.sigma),
  };
}
