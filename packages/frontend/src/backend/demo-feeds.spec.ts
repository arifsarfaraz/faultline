import { GDACS_URL, USGS_URL } from '@rayfin-app/shared';
import { expect, it, vi } from 'vitest';

import { readLiveFeeds } from './demo-feeds';

const at = Date.now() - 3_600_000;
const quakes = {
  features: [
    {
      id: 'us1',
      properties: { mag: 6, place: '9 km S of Hsinchu, Taiwan', time: at, updated: at },
      geometry: { coordinates: [120.97, 24.72, 10] },
    },
  ],
};
const storms = {
  features: [
    {
      geometry: { type: 'Point', coordinates: [125, 15] },
      properties: {
        eventtype: 'TC',
        eventid: 7,
        episodeid: 1,
        name: 'Tropical Cyclone TEST-26',
        alertlevel: 'Green',
        fromdate: new Date(at).toISOString(),
        todate: new Date().toISOString(),
        datemodified: new Date(at).toISOString(),
      },
    },
  ],
};

it('shows the earthquakes without waiting for the slower storms', async () => {
  let answer!: (response: Response) => void;
  const slow = new Promise<Response>((resolve) => (answer = resolve));
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === USGS_URL) return Promise.resolve(Response.json(quakes));
      if (url === GDACS_URL) return slow;
      return Promise.reject(new TypeError('no outline'));
    })
  );
  const live = readLiveFeeds();
  expect((await live.hazards()).map((h) => h.kind)).toEqual(['quake']);

  answer(Response.json(storms));
  const feeds = await live.feeds();
  expect(feeds.map((f) => [f.source, f.status, f.itemCount])).toEqual([
    ['gdacs', 'ok', 1],
    ['usgs', 'ok', 1],
  ]);
  expect((await live.hazards()).map((h) => h.kind)).toEqual(['cyclone', 'quake']);
});

it('keeps the earthquakes when the storms cannot be read', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url === USGS_URL
        ? Promise.resolve(Response.json(quakes))
        : Promise.resolve(new Response('busy', { status: 503 }))
    )
  );
  const live = readLiveFeeds();
  expect((await live.feeds()).map((f) => [f.source, f.status])).toEqual([
    ['gdacs', 'failed'],
    ['usgs', 'ok'],
  ]);
  expect(await live.hazards()).toHaveLength(1);
});
