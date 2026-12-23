import { daysDown, type DaysDown } from './downtime.js';
import { distanceKm } from './geo.js';
import { hypocentralKm, shakingAt } from './intensity.js';
import { OUTAGE_QUAKES, OUTAGE_ROWS } from './outages.data.js';

/** Used for every plant below, because none of them publishes its own. */
export const ASSUMED_RECOVER_DAYS = 120;

export interface TrackedOutage {
  who: string;
  where: string;
  event: string;
  magnitude: number;
  mmi: number;
  url: string;
  /** What the app would have said. */
  estimate: DaysDown;
  /** What happened. The two differ when the source is not exact. */
  actual: { low: number; high: number };
  /** The two ranges meet. */
  agrees: boolean;
}

export interface TrackRecord {
  /** Shortest estimate first. */
  outages: TrackedOutage[];
  agree: number;
  /** How many times too long or too short the likely figure typically is. */
  typicalFactor: number;
}

/** The days-down estimate set against factory stops that really happened. */
export function trackRecord(): TrackRecord {
  const outages = OUTAGE_ROWS.map(
    ([who, where, lon, lat, key, low, high, url]): TrackedOutage => {
      const quake = OUTAGE_QUAKES[key];
      const km = distanceKm([lon, lat], [quake.lon, quake.lat]);
      const shaking = shakingAt(quake.magnitude, hypocentralKm(km, quake.depthKm));
      const estimate = daysDown(ASSUMED_RECOVER_DAYS, shaking);
      return {
        who,
        where,
        event: quake.name,
        magnitude: quake.magnitude,
        mmi: shaking.mmi,
        url,
        estimate,
        actual: { low, high },
        agrees: high >= estimate.low && low <= estimate.high,
      };
    }
  ).sort((a, b) => a.estimate.likely - b.estimate.likely);
  // Ratios, because 5 days for 10 is as wrong as 50 for 100. The extra day keeps
  // a stop of less than one day from counting as infinitely wrong.
  const misses = outages.map(({ estimate, actual }) => {
    const middle = (actual.low + actual.high) / 2;
    return Math.abs(Math.log((estimate.likely + 1) / (middle + 1)));
  });
  return {
    outages,
    agree: outages.filter((o) => o.agrees).length,
    typicalFactor: Math.exp(
      misses.reduce((sum, miss) => sum + miss, 0) / misses.length
    ),
  };
}
