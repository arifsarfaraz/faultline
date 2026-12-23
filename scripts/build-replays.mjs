/**
 * Writes packages/shared/src/hazards/replays.data.ts from the public records of
 * real past events. Run it only to change the list:
 *
 *   npm run -w @rayfin-app/shared build && node scripts/build-replays.mjs
 */
import { writeFile } from 'node:fs/promises';

import {
  packBands,
  parseGdacs,
  parseGdacsOutline,
  parseUsgs,
} from '../packages/shared/dist/index.js';

// Id, name, and the local date people know it by.
const QUAKES = [
  ['usp0009eq0', 'Chi-Chi, Taiwan', '1999-09-21'],
  ['us20004y6h', 'Meinong, Taiwan', '2016-02-06'],
  ['us20005iis', 'Kumamoto, Japan', '2016-04-16'],
  ['us7000c7y0', 'Samos and Izmir', '2020-10-30'],
  ['us7000m9g4', 'Hualien, Taiwan', '2024-04-03'],
  ['us6000rdrz', 'Cebu, Philippines', '2025-09-30'],
  ['us6000tgb9', 'Kumamoto, Japan', '2026-07-28'],
];
const CYCLONES = [
  [1000853, 32, 'Typhoon Rai', '2021-12-12', '2021-12-20', '2021-12-16T12:00:00.000Z'],
  [1001090, 24, 'Typhoon Yagi', '2024-09-01', '2024-09-09', '2024-09-07T06:00:00.000Z'],
];

const get = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new Error(`${response.status} from ${url}`);
  return response.json();
};

const quakes = QUAKES.map(async ([id, name, day]) => {
  const event = await get(
    `https://earthquake.usgs.gov/fdsnws/event/1/query?eventid=${id}&format=geojson`
  );
  const [hazard] = parseUsgs({ features: [event] }).items;
  return { name, day, ...hazard };
});

const cyclones = CYCLONES.map(async ([id, episode, name, from, to, landfall]) => {
  const list = await get(
    `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC&fromdate=${from}&todate=${to}&alertlevel=red`
  );
  for (const f of list.features) f.properties.iscurrent = 'true';
  const event = parseGdacs(list).items.find((e) => e.hazard.key === `gdacs:TC:${id}`);
  const outline = await get(
    `https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?eventtype=TC&eventid=${id}&episodeid=${episode}`
  );
  const packed = packBands(parseGdacsOutline(outline, 'cyclone'), 3900);
  return { name, day: landfall.slice(0, 10), ...event.hazard, startedAt: landfall, bands: packed };
});

const rows = (await Promise.all([...quakes, ...cyclones])).sort((a, b) =>
  a.startedAt.localeCompare(b.startedAt)
);

const round = (n) => (typeof n === 'number' ? Number(n.toFixed(4)) : n);
const body = rows
  .map((r) => {
    const bands = typeof r.bands === 'string' ? r.bands : '';
    return `  {
    name: ${JSON.stringify(r.name)},
    day: ${JSON.stringify(r.day)},
    key: ${JSON.stringify(r.key)},
    kind: ${JSON.stringify(r.kind)},
    lat: ${round(r.lat)},
    lon: ${round(r.lon)},
    magnitude: ${round(r.magnitude)},
    depthKm: ${round(r.depthKm)},
    windKph: ${r.windKph},
    startedAt: ${JSON.stringify(r.startedAt)},
    url: ${JSON.stringify(r.url)},
    bands: ${JSON.stringify(bands)},
  },`;
  })
  .join('\n');

await writeFile(
  new URL('../packages/shared/src/hazards/replays.data.ts', import.meta.url),
  `// Written by scripts/build-replays.mjs from USGS and GDACS records. Do not edit.
export const REPLAY_ROWS = [
${body}
] as const;
`
);
console.log(rows.map((r) => `${r.startedAt.slice(0, 10)} ${r.name} ${r.magnitude ?? `${r.windKph} km/h`} ${String(r.bands).length} chars`).join('\n'));
