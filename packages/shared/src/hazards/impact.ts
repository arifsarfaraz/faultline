import type { Site } from '../network/types.js';
import { bandAt } from './gdacs.js';
import { distanceKm } from './geo.js';
import { daysDown, DAMAGE_STEPS, type DaysDown } from './downtime.js';
import {
  hypocentralKm,
  INTENSITY_RANGE,
  isInIntensityRange,
  shakingAt,
  type Shaking,
} from './intensity.js';
import type { Hazard } from './types.js';

/** Shaking below this is felt but not expected to stop a site. */
export const TOUCH_MMI = DAMAGE_STEPS[0].mmi;
/** A volcano this close is worth a phone call. */
const VOLCANO_KM = 50;
/** How far to look when an earthquake is too large for the equation. */
const GREAT_QUAKE_KM = 600;

/** One site touched by one event. */
export interface Impact {
  site: string;
  hazardKey: string;
  /** From the site to the centre of the event, along the ground. */
  distanceKm: number;
  shaking: Shaking | null;
  /** Wind in km/h, or 0 inside a flooded area. Null for earthquakes. */
  band: number | null;
  /** Null when no honest estimate exists and someone has to ask the site. */
  days: DaysDown | null;
}

/**
 * What an event does to a site, or null if it does not reach it.
 *
 * `knownBand` is a match made earlier against the full outline. Pass it when the
 * outline at hand has been thinned for drawing.
 */
export function impactOn(
  site: Site,
  hazard: Hazard,
  knownBand?: number | null
): Impact | null {
  const surfaceKm = distanceKm([site.lon, site.lat], [hazard.lon, hazard.lat]);
  const base = { site: site.code, hazardKey: hazard.key, distanceKm: surfaceKm };

  if (hazard.kind === 'quake') {
    const magnitude = hazard.magnitude ?? 0;
    const reach = hypocentralKm(surfaceKm, hazard.depthKm ?? 10);
    if (magnitude > INTENSITY_RANGE.maxMagnitude) {
      // The rupture is hundreds of kilometres long, so distance to its start
      // says little. Flag every site nearby and leave the number to a person.
      return surfaceKm <= GREAT_QUAKE_KM
        ? { ...base, shaking: null, band: null, days: null }
        : null;
    }
    if (!isInIntensityRange(magnitude, reach)) return null;
    const shaking = shakingAt(magnitude, reach);
    if (shaking.mmi < TOUCH_MMI) return null;
    return {
      ...base,
      shaking,
      band: null,
      days: daysDown(site.recoverDays, shaking),
    };
  }

  if (hazard.kind === 'volcano') {
    return surfaceKm <= VOLCANO_KM
      ? { ...base, shaking: null, band: null, days: null }
      : null;
  }

  const band =
    knownBand === undefined
      ? bandAt([site.lon, site.lat], hazard.bands)
      : knownBand;
  return band === null ? null : { ...base, shaking: null, band, days: null };
}

export interface NearMiss {
  site: string;
  hazardKey: string;
  distanceKm: number;
  mmi: number;
}

/** Earthquakes a site could feel without being touched, strongest first. */
export function nearMisses(
  sites: readonly Site[],
  hazards: readonly Hazard[],
  limit: number
): NearMiss[] {
  const best = new Map<string, NearMiss>();
  for (const hazard of hazards) {
    if (hazard.kind !== 'quake' || hazard.magnitude === null) continue;
    for (const site of sites) {
      const km = distanceKm([site.lon, site.lat], [hazard.lon, hazard.lat]);
      const reach = hypocentralKm(km, hazard.depthKm ?? 10);
      if (!isInIntensityRange(hazard.magnitude, reach)) continue;
      const { mmi } = shakingAt(hazard.magnitude, reach);
      if (mmi >= TOUCH_MMI) continue;
      const known = best.get(site.code);
      if (!known || mmi > known.mmi) {
        best.set(site.code, {
          site: site.code, hazardKey: hazard.key, distanceKm: km, mmi,
        });
      }
    }
  }
  return [...best.values()].sort((a, b) => b.mmi - a.mmi).slice(0, limit);
}
