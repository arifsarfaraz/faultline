import type { LonLat } from './geo.js';

export const HAZARD_KINDS = ['quake', 'cyclone', 'flood', 'volcano'] as const;
export type HazardKind = (typeof HAZARD_KINDS)[number];

export const ALERTS = ['green', 'orange', 'red'] as const;
export type Alert = (typeof ALERTS)[number];

/** An area with one severity: a wind speed in km/h, or 0 for a flooded area. */
export interface Band {
  level: number;
  /** Each polygon is an outer ring followed by any holes. */
  polygons: LonLat[][][];
}

export interface Hazard {
  /** Source and its own id, such as `usgs:us7000m9g4`. */
  key: string;
  kind: HazardKind;
  /** Where or what, without the magnitude: "15 km S of Hualien City, Taiwan". */
  title: string;
  lat: number;
  lon: number;
  magnitude: number | null;
  depthKm: number | null;
  /** Highest wind reported, cyclones only. */
  windKph: number | null;
  alert: Alert | null;
  startedAt: string;
  updatedAt: string;
  url: string;
  bands: Band[];
}

export class FeedFormatError extends Error {
  override name = 'FeedFormatError';
}

export interface ParsedFeed<T> {
  items: T[];
  /** Records that were unreadable. Reported, never hidden. */
  skipped: number;
}
