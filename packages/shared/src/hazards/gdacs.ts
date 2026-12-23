import { insidePolygon, encodeLine, decodeLine, simplify, type LonLat } from './geo.js';
import { iso, isRecord, numberOrNull, textOr } from './read.js';
import {
  ALERTS,
  FeedFormatError,
  type Alert,
  type Band,
  type Hazard,
  type HazardKind,
  type ParsedFeed,
} from './types.js';

/** Current events from the Global Disaster Alert and Coordination System. */
export const GDACS_URL =
  'https://www.gdacs.org/gdacsapi/api/events/geteventlist/EVENTS4APP';

/** Earthquakes come from USGS. Droughts and wildfires have no usable outline. */
const KINDS: Readonly<Record<string, HazardKind>> = {
  TC: 'cyclone',
  FL: 'flood',
  VO: 'volcano',
};

export interface GdacsEvent {
  hazard: Hazard;
  /** Where to get the outline, or null when a point is all there is. */
  outlineUrl: string | null;
}

export function parseGdacs(json: unknown): ParsedFeed<GdacsEvent> {
  if (!isRecord(json) || !Array.isArray(json.features)) {
    throw new FeedFormatError('GDACS sent something other than an event list.');
  }
  const items: GdacsEvent[] = [];
  let skipped = 0;
  for (const feature of json.features) {
    const p = isRecord(feature) ? feature.properties : null;
    if (!isRecord(p)) {
      skipped++;
      continue;
    }
    if (!(String(p.eventtype) in KINDS) || p.iscurrent === 'false') continue;
    const event = readEvent(feature as Record<string, unknown>, p);
    if (event) items.push(event);
    else skipped++;
  }
  return { items, skipped };
}

function readEvent(
  feature: Record<string, unknown>,
  p: Record<string, unknown>
): GdacsEvent | null {
  const type = String(p.eventtype);
  const kind = KINDS[type];
  const event = numberOrNull(p.eventid);
  const episode = numberOrNull(p.episodeid);
  const at = isRecord(feature.geometry) ? feature.geometry.coordinates : null;
  const lon = Array.isArray(at) ? numberOrNull(at[0]) : null;
  const lat = Array.isArray(at) ? numberOrNull(at[1]) : null;
  const startedAt = iso(p.fromdate);
  if (
    !Number.isInteger(event) || !Number.isInteger(episode) ||
    lon === null || lat === null || !startedAt
  ) {
    return null;
  }
  const alert = textOr(p.alertlevel, '').toLowerCase();
  const severity = isRecord(p.severitydata)
    ? numberOrNull(p.severitydata.severity)
    : null;
  return {
    hazard: {
      key: `gdacs:${type}:${event}`,
      kind,
      title: titleOf(kind, textOr(p.name, textOr(p.country, 'Unnamed event'))),
      lat,
      lon,
      magnitude: null,
      depthKm: null,
      windKph: kind === 'cyclone' && severity ? Math.round(severity) : null,
      alert: (ALERTS as readonly string[]).includes(alert) ? (alert as Alert) : null,
      startedAt,
      updatedAt: iso(p.datemodified) ?? startedAt,
      // Both links are built from checked numbers, never taken from the feed.
      url: `https://www.gdacs.org/report.aspx?eventtype=${type}&eventid=${event}`,
      bands: [],
    },
    outlineUrl:
      kind === 'volcano'
        ? null
        : `https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?eventtype=${type}&eventid=${event}&episodeid=${episode}`,
  };
}

/** "Tropical Cyclone YAGI-24" reads better as "Cyclone Yagi". */
function titleOf(kind: HazardKind, name: string): string {
  if (kind !== 'cyclone') return name.slice(0, 180);
  const bare = name.replace(/^tropical cyclone\s+/i, '').replace(/-\d+$/, '');
  const proper = bare.charAt(0).toUpperCase() + bare.slice(1).toLowerCase();
  return `Cyclone ${proper}`.slice(0, 180);
}

/** Reads wind bands, or the affected area of a flood, from a GDACS outline. */
export function parseGdacsOutline(json: unknown, kind: HazardKind): Band[] {
  if (!isRecord(json) || !Array.isArray(json.features)) {
    throw new FeedFormatError('GDACS sent something other than an outline.');
  }
  const bands = new Map<number, LonLat[][][]>();
  for (const feature of json.features) {
    if (!isRecord(feature) || !isRecord(feature.properties)) continue;
    const label = textOr(feature.properties.polygonlabel, '');
    const shape = textOr(feature.properties.Class, '');
    let level: number;
    if (kind === 'cyclone') {
      // Only the summary bands. The feed also has one set per forecast hour.
      const speed = /^(\d+) km\/h$/.exec(label);
      if (!speed || !shape.startsWith('Poly_')) continue;
      level = Number(speed[1]);
    } else {
      if (shape !== 'Poly_Affected') continue;
      level = 0;
    }
    const polygons = readPolygons(feature.geometry);
    bands.set(level, [...(bands.get(level) ?? []), ...polygons]);
  }
  return [...bands]
    .map(([level, polygons]) => ({ level, polygons }))
    .filter((band) => band.polygons.length > 0)
    .sort((a, b) => a.level - b.level);
}

function readPolygons(geometry: unknown): LonLat[][][] {
  if (!isRecord(geometry) || !Array.isArray(geometry.coordinates)) return [];
  const shapes =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  return shapes
    .map((rings: unknown) =>
      Array.isArray(rings) ? rings.map(readRing).filter((r) => r.length > 3) : []
    )
    .filter((rings) => rings.length > 0);
}

function readRing(ring: unknown): LonLat[] {
  if (!Array.isArray(ring)) return [];
  const points: LonLat[] = [];
  for (const point of ring) {
    if (!Array.isArray(point)) continue;
    const lon = numberOrNull(point[0]);
    const lat = numberOrNull(point[1]);
    if (lon !== null && lat !== null) points.push([lon, lat]);
  }
  return points;
}

/** The strongest band a point is inside, or null if it is outside them all. */
export function bandAt(point: LonLat, bands: readonly Band[]): number | null {
  let strongest: number | null = null;
  for (const band of bands) {
    if (strongest !== null && band.level <= strongest) continue;
    if (band.polygons.some((rings) => insidePolygon(point, rings))) {
      strongest = band.level;
    }
  }
  return strongest;
}

/**
 * Bands as compact text for drawing, thinned until they fit `maxChars`.
 *
 * Sites are matched against the full outline before this, so thinning changes
 * the picture slightly and never the result.
 */
export function packBands(bands: readonly Band[], maxChars: number): string {
  for (let tolerance = 0.02; tolerance < 6; tolerance *= 1.6) {
    const smallest = tolerance * 3;
    const text = JSON.stringify(
      bands.map((band) => ({
        l: band.level,
        p: band.polygons
          .filter((rings) => spanDeg(rings[0]) > smallest)
          .map((rings) =>
            rings
              .filter((ring, i) => i === 0 || spanDeg(ring) > smallest)
              .map((ring) => encodeLine(simplify(ring, tolerance)))
          ),
      }))
    );
    if (text.length <= maxChars) return text;
  }
  return '[]';
}

export function unpackBands(text: string | null | undefined): Band[] {
  if (!text) return [];
  const rows = JSON.parse(text) as { l: number; p: string[][] }[];
  return rows.map((row) => ({
    level: row.l,
    polygons: row.p.map((rings) => rings.map(decodeLine)),
  }));
}

function spanDeg(ring: readonly LonLat[]): number {
  const lons = ring.map((p) => p[0]);
  const lats = ring.map((p) => p[1]);
  return Math.max(
    Math.max(...lons) - Math.min(...lons),
    Math.max(...lats) - Math.min(...lats)
  );
}
