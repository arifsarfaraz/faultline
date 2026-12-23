/** Longitude first, as in GeoJSON. */
export type LonLat = readonly [lon: number, lat: number];

const EARTH_RADIUS_KM = 6371.0088;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in kilometres. */
export function distanceKm(a: LonLat, b: LonLat): number {
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Brings a longitude to within 180 degrees of `reference`. */
export function unwrapLon(lon: number, reference: number): number {
  let x = lon;
  while (x - reference > 180) x -= 360;
  while (x - reference < -180) x += 360;
  return x;
}

/**
 * Whether a point is inside a ring, by the even-odd rule.
 *
 * Each corner is placed next to the one before it, so a ring that crosses the
 * 180 degree line stays in one piece. The point is then moved to the same turn
 * of the globe as the ring.
 */
export function insideRing(point: LonLat, ring: readonly LonLat[]): boolean {
  if (ring.length < 3) return false;
  const lons = new Float64Array(ring.length);
  let west = (lons[0] = ring[0][0]);
  for (let i = 1; i < ring.length; i++) {
    lons[i] = unwrapLon(ring[i][0], lons[i - 1]);
    west = Math.min(west, lons[i]);
  }
  let px = point[0];
  while (px < west) px += 360;
  while (px >= west + 360) px -= 360;
  const py = point[1];

  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i][1];
    const yj = ring[j][1];
    if (
      yi > py !== yj > py &&
      px < ((lons[j] - lons[i]) * (py - yi)) / (yj - yi) + lons[i]
    ) {
      inside = !inside;
    }
  }
  return inside;
}

/** Whether a point is inside a polygon: in the outer ring and in no hole. */
export function insidePolygon(
  point: LonLat,
  rings: readonly (readonly LonLat[])[]
): boolean {
  if (rings.length === 0 || !insideRing(point, rings[0])) return false;
  return !rings.slice(1).some((hole) => insideRing(point, hole));
}

/** Drops points that lie within `toleranceDeg` of the line around them. */
export function simplify(
  line: readonly LonLat[],
  toleranceDeg: number
): LonLat[] {
  if (line.length < 3) return [...line];
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let worst = 0;
    let at = -1;
    for (let i = first + 1; i < last; i++) {
      const d = offsetFromSegment(line[i], line[first], line[last]);
      if (d > worst) {
        worst = d;
        at = i;
      }
    }
    if (at > 0 && worst > toleranceDeg) {
      keep[at] = 1;
      stack.push([first, at], [at, last]);
    }
  }
  return line.filter((_, i) => keep[i] === 1);
}

function offsetFromSegment(p: LonLat, a: LonLat, b: LonLat): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length2 = dx * dx + dy * dy;
  const t =
    length2 === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2)
        );
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

const PRECISION = 100;

/**
 * Packs a line into text using Google's polyline format at 0.01 degrees, about
 * 1 km. A 100-point outline takes roughly 400 characters instead of 1,600.
 */
export function encodeLine(line: readonly LonLat[]): string {
  let out = '';
  let prevLat = 0;
  let prevLon = 0;
  for (const [lon, lat] of line) {
    const y = Math.round(lat * PRECISION);
    const x = Math.round(lon * PRECISION);
    out += encodeNumber(y - prevLat) + encodeNumber(x - prevLon);
    prevLat = y;
    prevLon = x;
  }
  return out;
}

function encodeNumber(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  return out + String.fromCharCode(v + 63);
}

export function decodeLine(text: string): LonLat[] {
  const line: LonLat[] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const next = (): number => {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = text.charCodeAt(i++) - 63;
      if (Number.isNaN(byte)) throw new Error('The outline text is cut short.');
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < text.length) {
    lat += next();
    lon += next();
    line.push([lon / PRECISION, lat / PRECISION]);
  }
  return line;
}
