import type { LonLat } from '@rayfin-app/shared';

/** Where the chart is looking: screen = world × k + (x, y). */
export interface View {
  /** Pixels per degree of longitude. */
  k: number;
  x: number;
  y: number;
}

export interface Box {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface Size {
  width: number;
  height: number;
}

export type Rect = readonly [
  left: number, top: number, right: number, bottom: number,
];

/** Width of the graduated border, and the room it and its numbers take. */
export const BAND = 7;
export const MARGIN = { top: 10, right: 10, bottom: 26, left: 44 };

/** Keeps what matters out from under the zoom buttons. */
const CONTROLS = 34;

/** What the zoom buttons cover. Goes with `.chart-zoom` in the styles. */
export function zoomButtons({ width }: Size): Rect {
  return [width - 52, 18, width - 18, 118];
}

const RAD = Math.PI / 180;
const KM_PER_DEGREE = 111.195;

/** As far as the coastline file reaches. */
export const WORLD: Box = { west: -30, south: -30, east: 170, north: 74 };
export const MAX_K = 130;

/** Mercator height, in degrees of longitude and growing downwards. */
export function worldY(lat: number): number {
  return -Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / RAD;
}

function latAt(y: number): number {
  return (2 * Math.atan(Math.exp(-y * RAD)) - Math.PI / 2) / RAD;
}

export function toScreen(view: View, [lon, lat]: LonLat): [number, number] {
  return [lon * view.k + view.x, worldY(lat) * view.k + view.y];
}

export function toLonLat(view: View, x: number, y: number): [number, number] {
  return [(x - view.x) / view.k, latAt((y - view.y) / view.k)];
}

/** Length of a distance on screen. Mercator stretches it away from the equator. */
export function pixels(view: View, km: number, lat: number): number {
  return (km / (KM_PER_DEGREE * Math.cos(lat * RAD))) * view.k;
}

/** Zoomed out so far that the coastline just fills the frame. */
export function smallestK({ width, height }: Size): number {
  return Math.max(
    width / (WORLD.east - WORLD.west),
    height / (worldY(WORLD.south) - worldY(WORLD.north))
  );
}

/** Centres a box with some room around it, without leaving the coastline. */
export function fit(box: Box, size: Size, padding: number): View {
  const top = worldY(box.north);
  const bottom = worldY(box.south);
  const room = (length: number) => Math.max(40, length - padding * 2);
  const clear = size.width - CONTROLS;
  const k = Math.min(
    MAX_K,
    Math.max(
      smallestK(size),
      Math.min(
        room(clear) / Math.max(1e-6, box.east - box.west),
        room(size.height) / Math.max(1e-6, bottom - top)
      )
    )
  );
  const hold = (offset: number, start: number, end: number, length: number) =>
    Math.min(-start * k, Math.max(length - end * k, offset));
  return {
    k,
    x: hold(
      clear / 2 - ((box.west + box.east) / 2) * k,
      WORLD.west,
      WORLD.east,
      size.width
    ),
    y: hold(
      size.height / 2 - ((top + bottom) / 2) * k,
      worldY(WORLD.north),
      worldY(WORLD.south),
      size.height
    ),
  };
}

export function boxAround(
  points: readonly LonLat[],
  marginDegrees = 0
): Box | null {
  if (points.length === 0) return null;
  const lons = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return {
    west: Math.min(...lons) - marginDegrees,
    east: Math.max(...lons) + marginDegrees,
    south: Math.min(...lats) - marginDegrees,
    north: Math.max(...lats) + marginDegrees,
  };
}

/** A step that leaves at least `minPixels` between marks at this zoom. */
export function degreeStep(k: number, minPixels = 64): number {
  return [1, 2, 5, 10, 20, 30].find((step) => step * k >= minPixels) ?? 30;
}

/** `120°E`, `0°`, `35°N`. */
export function degreeLabel(value: number, axis: 'lon' | 'lat'): string {
  if (value === 0) return '0°';
  const letter = axis === 'lon' ? (value > 0 ? 'E' : 'W') : value > 0 ? 'N' : 'S';
  return `${Math.abs(value)}°${letter}`;
}

export function stepsBetween(from: number, to: number, step: number): number[] {
  const values: number[] = [];
  for (let v = Math.ceil(from / step) * step; v <= to; v += step) values.push(v);
  return values;
}
