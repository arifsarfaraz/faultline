import { unpackBands } from './gdacs.js';
import { REPLAY_ROWS } from './replays.data.js';
import type { Hazard } from './types.js';

export interface Replay extends Hazard {
  name: string;
  /** Local date it struck, such as 2016-04-16. */
  day: string;
}

let replays: Replay[] | undefined;

/** Real past events, run against today's network. Oldest first. */
export function allReplays(): readonly Replay[] {
  replays ??= REPLAY_ROWS.map((row) => ({
    name: row.name,
    day: row.day,
    key: row.key,
    kind: row.kind,
    title: row.name,
    lat: row.lat,
    lon: row.lon,
    magnitude: row.magnitude,
    depthKm: row.depthKm,
    windKph: row.windKph,
    alert: null,
    startedAt: row.startedAt,
    updatedAt: row.startedAt,
    url: row.url,
    bands: unpackBands(row.bands),
  }));
  return replays;
}

export function findReplay(key: string): Replay | null {
  return allReplays().find((replay) => replay.key === key) ?? null;
}
