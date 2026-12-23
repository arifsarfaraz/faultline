import type { DaysDown } from '../hazards/downtime.js';
import type { Impact } from '../hazards/impact.js';
import type { IndexedNetwork } from '../network/index-network.js';
import {
  actionWindow,
  daysUntilLoss,
  lostProfit,
  type Window,
} from './disruption.js';

/** What one touched site could cost. */
export interface Estimate {
  days: DaysDown | null;
  /** Smallest loss possible for each of the three day counts. */
  lossUsd: DaysDown | null;
  /** Days every sale can be met with this site down, or null if always. */
  coverDays: number | null;
  /** Null when the likely outage costs no sales, or no estimate exists. */
  window: Window | null;
}

/**
 * Puts numbers on an impact.
 *
 * The browser shows these before anyone opens an incident, and the server works
 * them out again from stored data when someone does, so both come from here.
 */
export function estimateImpact(
  net: IndexedNetwork,
  impact: Pick<Impact, 'site' | 'days'>
): Estimate {
  const { site, days } = impact;
  const coverDays = daysUntilLoss(net, [{ site, days: Infinity }]);
  if (!days) return { days, lossUsd: null, coverDays, window: null };
  const loss = (d: number) => lostProfit(net, [{ site, days: d }]);
  return {
    days,
    lossUsd: {
      low: loss(days.low),
      likely: loss(days.likely),
      high: loss(days.high),
    },
    coverDays,
    window: actionWindow(net, [{ site, days: days.likely }]),
  };
}
