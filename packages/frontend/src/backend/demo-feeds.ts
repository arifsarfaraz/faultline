import {
  bandAt,
  GDACS_URL,
  parseGdacs,
  parseGdacsOutline,
  parseUsgs,
  sampleNetwork,
  USGS_URL,
  type FeedReport,
} from '@rayfin-app/shared';

import type { LiveHazard } from './types';

interface LiveFeeds {
  /** What has arrived by now. Waits for the earthquakes, not for the storms. */
  hazards: () => Promise<LiveHazard[]>;
  /** How both went. Waits for both. */
  feeds: () => Promise<FeedReport[]>;
}

/**
 * Reads both feeds from the browser. In the real app the server does this, once
 * for everybody. Storms can take several seconds, so they join when they come.
 */
export function readLiveFeeds(): LiveFeeds {
  const storms = report('gdacs', readGdacs);
  const quakes = report('usgs', readUsgs);
  let arrived: LiveHazard[] = [];
  void storms.then(({ hazards }) => {
    arrived = hazards;
  });
  return {
    hazards: async () => {
      const { hazards } = await quakes;
      return [...arrived, ...hazards];
    },
    feeds: async () => [(await storms).feed, (await quakes).feed],
  };
}

async function report(source: string, read: () => Promise<LiveHazard[]>) {
  const checkedAt = new Date().toISOString();
  const feed = { source, checkedAt, itemCount: 0, message: null };
  try {
    const hazards = await read();
    return {
      hazards,
      feed: {
        ...feed,
        status: 'ok' as const,
        succeededAt: checkedAt,
        itemCount: hazards.length,
      },
    };
  } catch {
    return {
      hazards: [],
      feed: {
        ...feed,
        status: 'failed' as const,
        succeededAt: null,
        message: `${source.toUpperCase()} did not answer.`,
      },
    };
  }
}

async function readUsgs(): Promise<LiveHazard[]> {
  const { items } = parseUsgs(await getJson(USGS_URL));
  return items.map((hazard) => ({ ...hazard, matches: null }));
}

async function readGdacs(): Promise<LiveHazard[]> {
  const { items } = parseGdacs(await getJson(GDACS_URL));
  const { sites } = sampleNetwork();
  return Promise.all(
    items.map(async ({ hazard, outlineUrl }) => {
      if (!outlineUrl) return { ...hazard, matches: null };
      try {
        const bands = parseGdacsOutline(await getJson(outlineUrl), hazard.kind);
        const matches: Record<string, number> = {};
        for (const { code, lat, lon } of sites) {
          const level = bandAt([lon, lat], bands);
          if (level !== null) matches[code] = level;
        }
        return { ...hazard, bands, matches };
      } catch {
        // Without its outline the event is still worth a point on the chart.
        return { ...hazard, matches: null };
      }
    })
  );
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
