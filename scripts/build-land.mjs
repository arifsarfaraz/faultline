/**
 * Cuts the coastline the chart needs out of Natural Earth's 1:50m land.
 *
 * Land only, no country borders: the chart is about distance to a hazard, and
 * borders would add nothing to that. Natural Earth is in the public domain.
 *
 *   node scripts/build-land.mjs
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import { feature } from 'topojson-client';

import {
  encodeLine,
  insideRing,
  simplify,
  unwrapLon,
} from '../packages/shared/dist/index.js';

const WEST = -30;
const EAST = 170;
const SOUTH = -30;
const NORTH = 74;
/** In degrees. About a pixel at the closest zoom. */
const TOLERANCE = 0.012;

const require = createRequire(import.meta.url);
const world = JSON.parse(
  await readFile(require.resolve('world-atlas/land-50m.json'), 'utf8')
);
const shapes = feature(world, world.objects.land).features.flatMap((f) =>
  f.geometry.type === 'Polygon'
    ? [f.geometry.coordinates]
    : f.geometry.coordinates
);

/**
 * Lets a ring run on past 180°, where the file would jump to -180°, and then
 * puts its middle back on the map. Eurasia starts in Chukotka, on the far side.
 */
function unwrap(ring) {
  let last = ring[0][0];
  const run = ring.map(([lon, lat]) => [(last = unwrapLon(lon, last)), lat]);
  const lons = run.map(([lon]) => lon);
  const middle = (Math.min(...lons) + Math.max(...lons)) / 2;
  const turn = Math.round(middle / 360) * 360;
  return run.map(([lon, lat]) => [lon - turn, lat]);
}

const rings = shapes.flatMap((polygon) =>
  polygon.map(unwrap).filter((ring) => {
    const lons = ring.map(([lon]) => lon);
    const lats = ring.map(([, lat]) => lat);
    return (
      Math.max(...lons) > WEST &&
      Math.min(...lons) < EAST &&
      Math.max(...lats) > SOUTH &&
      Math.min(...lats) < NORTH
    );
  })
);
const coast = rings
  .map((ring) => simplify(ring, TOLERANCE))
  .filter((ring) => ring.length > 3);
const packed = coast.map(encodeLine);

// A coastline can go wrong without an error, so ask it a few easy questions.
const isLand = (at) => coast.filter((ring) => insideRing(at, ring)).length % 2 === 1;
for (const [place, at, expected] of [
  ['Wrocław', [17.03, 51.11], true],
  ['Kano', [8.52, 12], true],
  ['Chennai inland', [79.5, 13], true],
  ['Taichung', [120.68, 24.15], true],
  ['Siberia', [120, 65], true],
  ['Bay of Bengal', [88, 13], false],
  ['Philippine Sea', [132, 18], false],
  ['Caspian Sea', [51, 41.5], false],
]) {
  if (isLand(at) !== expected) {
    throw new Error(`${place} should be ${expected ? 'land' : 'water'}.`);
  }
}
const jump = coast.some((ring) =>
  ring.some(([lon], i) => i > 0 && Math.abs(lon - ring[i - 1][0]) > 60)
);
if (jump) throw new Error('A coastline jumps across the map.');

const target = new URL(
  '../packages/frontend/src/chart/land.json',
  import.meta.url
);
await writeFile(target, JSON.stringify(packed));
const points = rings.reduce((sum, ring) => sum + ring.length, 0);
console.log(
  `${packed.length} coastlines, ${points} points in, ${JSON.stringify(packed).length} characters out`
);
