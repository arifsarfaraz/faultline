import { FeedFormatError, type Hazard, type ParsedFeed } from './types.js';
import { iso, isRecord, numberOrNull, textOr } from './read.js';

/** Magnitude 4.5 and above, past seven days. Updated every minute. */
export const USGS_URL =
  'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson';

export function parseUsgs(json: unknown): ParsedFeed<Hazard> {
  if (!isRecord(json) || !Array.isArray(json.features)) {
    throw new FeedFormatError('USGS sent something other than an event list.');
  }
  const items: Hazard[] = [];
  let skipped = 0;
  for (const feature of json.features) {
    const hazard = readQuake(feature);
    if (hazard === 'not-a-quake') continue;
    if (hazard) items.push(hazard);
    else skipped++;
  }
  return { items, skipped };
}

function readQuake(feature: unknown): Hazard | 'not-a-quake' | null {
  if (!isRecord(feature) || !isRecord(feature.properties)) return null;
  const p = feature.properties;
  // The feed also lists quarry blasts, ice quakes and the like.
  if (p.type !== undefined && p.type !== 'earthquake') return 'not-a-quake';
  const id = textOr(feature.id, '');
  const at = isRecord(feature.geometry) ? feature.geometry.coordinates : null;
  if (!/^[a-z0-9_]{3,60}$/i.test(id) || !Array.isArray(at)) return null;
  const lon = numberOrNull(at[0]);
  const lat = numberOrNull(at[1]);
  const magnitude = numberOrNull(p.mag);
  const startedAt = iso(p.time);
  if (lon === null || lat === null || magnitude === null || !startedAt) {
    return null;
  }
  return {
    key: `usgs:${id}`,
    kind: 'quake',
    title: textOr(p.place, 'Unnamed location').slice(0, 180),
    lat,
    lon,
    magnitude,
    depthKm: Math.max(0, numberOrNull(at[2]) ?? 10),
    windKph: null,
    alert: null,
    startedAt,
    updatedAt: iso(p.updated) ?? startedAt,
    // Built from the checked id, so a feed can never plant its own link.
    url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`,
    bands: [],
  };
}
