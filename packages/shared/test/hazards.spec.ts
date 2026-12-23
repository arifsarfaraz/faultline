import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DAMAGE_STEPS, damageShare, daysDown } from '../src/hazards/downtime.js';
import {
  bandAt,
  packBands,
  parseGdacs,
  parseGdacsOutline,
  unpackBands,
} from '../src/hazards/gdacs.js';
import {
  decodeLine,
  distanceKm,
  encodeLine,
  insidePolygon,
  type LonLat,
} from '../src/hazards/geo.js';
import { impactOn, nearMisses, TOUCH_MMI } from '../src/hazards/impact.js';
import {
  hypocentralKm,
  numeral,
  radiusForIntensity,
  shakingAt,
} from '../src/hazards/intensity.js';
import { allReplays, findReplay } from '../src/hazards/replays.js';
import { trackRecord } from '../src/hazards/track-record.js';
import type { Hazard } from '../src/hazards/types.js';
import { parseUsgs } from '../src/hazards/usgs.js';
import { sampleNetwork } from '../src/network/sample.js';
import { seeded } from './random.js';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const { sites } = sampleNetwork();
const site = (code: string) => sites.find((s) => s.code === code)!;

describe('shaking', () => {
  // Worked by hand from the published equation. Magnitude 7 at 10 km:
  // Rm = -0.209 + 2.042 e^2 = 14.879, sqrt(10^2 + Rm^2) = 17.927,
  // 2.085 + 9.996 - 1.402 ln(17.927) = 8.034.
  // Magnitude 6 at 100 km: Rm = 5.342, sqrt(100^2 + Rm^2) = 100.14,
  // 10.653 - 1.402 ln(100.14) + 0.078 ln(100 / 50) = 4.249.
  it.each([
    [7, 10, 8.034],
    [5, 10, 5.974],
    [6, 100, 4.249],
  ])('magnitude %f at %f km is intensity %f', (magnitude, km, expected) => {
    expect(shakingAt(magnitude, km).mmi).toBeCloseTo(expected, 2);
  });

  it('stays close to the maps USGS published for real earthquakes', () => {
    const readings: { magnitude: number; reachKm: number; shakemap: number }[] =
      fixture('shakemap-readings.json');
    expect(readings.length).toBeGreaterThanOrEqual(16);
    const gaps = readings.map((r) => shakingAt(r.magnitude, r.reachKm).mmi - r.shakemap);
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    expect(Math.abs(mean)).toBeLessThan(0.25);
    expect(Math.max(...gaps.map(Math.abs))).toBeLessThan(1);
  });

  it('gets weaker with distance and stronger with magnitude', () => {
    for (let km = 1; km < 300; km += 7) {
      expect(shakingAt(6.5, km + 7).mmi).toBeLessThanOrEqual(shakingAt(6.5, km).mmi);
      expect(shakingAt(7, km).mmi).toBeGreaterThan(shakingAt(6, km).mmi);
    }
  });

  it('finds the distance at which an intensity is reached', () => {
    const km = radiusForIntensity(7, 10, 6)!;
    expect(shakingAt(7, hypocentralKm(km, 10)).mmi).toBeCloseTo(6, 6);
    expect(radiusForIntensity(5, 60, 8)).toBeNull();
  });

  it('writes intensities as numerals', () => {
    expect([1, 4.49, 4.5, 7.7, 12].map(numeral)).toEqual(['I', 'IV', 'V', 'VIII', 'X']);
  });
});

describe('days down', () => {
  it('starts at nothing, ends at a full recovery and never goes backwards', () => {
    expect(damageShare(4)).toBe(0);
    expect(damageShare(9.5)).toBe(1);
    for (const step of DAMAGE_STEPS) expect(damageShare(step.mmi)).toBeCloseTo(step.share, 9);
    for (let m = 1; m < 10; m += 0.1) {
      expect(damageShare(m + 0.1)).toBeGreaterThanOrEqual(damageShare(m));
    }
  });

  it('puts the likely figure inside its range', () => {
    const d = daysDown(100, { mmi: 7, sigma: 1 });
    expect(d.low).toBeLessThan(d.likely);
    expect(d.high).toBeGreaterThan(d.likely);
    expect(d.high).toBeLessThanOrEqual(100);
  });

  it('counts in whole days, so the days on screen are the days that get priced', () => {
    for (let mmi = 4; mmi < 10; mmi += 0.13) {
      for (const days of Object.values(daysDown(45, { mmi, sigma: 0.9 }))) {
        expect(Number.isInteger(days)).toBe(true);
      }
    }
  });
});

describe('the estimate against real outages', () => {
  const { outages, agree, typicalFactor } = trackRecord();

  it('agrees with 21 of 27 documented stops', () => {
    // The Method page and the README both say so. Change the shares, and this
    // is where it shows.
    expect(outages).toHaveLength(27);
    expect(agree).toBe(21);
    expect(typicalFactor).toBeCloseTo(2.29, 2);
  });

  it('counts a stop as agreeing by the days it shows, with nothing added', () => {
    for (const { who, estimate, actual, agrees } of outages) {
      const meets = actual.high >= estimate.low && actual.low <= estimate.high;
      expect(agrees, who).toBe(meets);
    }
  });

  it('compares only earthquakes the equation was made for', () => {
    for (const { mmi, magnitude, estimate, actual } of outages) {
      expect(mmi).toBeGreaterThan(4.5);
      expect(magnitude).toBeLessThanOrEqual(7.9);
      expect(estimate.high).toBeLessThanOrEqual(120);
      expect(actual.high).toBeGreaterThanOrEqual(actual.low);
    }
  });

  it('names a source for each', () => {
    for (const { url } of outages) expect(url).toMatch(/^https:\/\//);
  });
});

describe('the USGS feed', () => {
  it('reads a real week in full', () => {
    const feed = parseUsgs(fixture('usgs-week.json'));
    expect(feed.items).toHaveLength(99);
    expect(feed.skipped).toBe(0);
    const first = feed.items.find((h) => h.key === 'usgs:us7000u7xj')!;
    expect(first).toMatchObject({
      kind: 'quake', magnitude: 5.4, lat: 64.6137, lon: -17.7905, depthKm: 10,
      title: '120 km S of Akureyri, Iceland',
      url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000u7xj',
    });
  });

  it('counts broken records and keeps the rest', () => {
    const good = fixture('usgs-week.json').features[0];
    const feed = parseUsgs({
      features: [good, null, { id: 'x' }, { ...good, id: '../../evil' },
        { ...good, properties: { ...good.properties, mag: null } },
        { ...good, properties: { ...good.properties, type: 'quarry blast' } }],
    });
    expect(feed.items).toHaveLength(1);
    expect(feed.skipped).toBe(4);
  });

  it('refuses a page that is not the feed', () => {
    for (const bad of [null, 'error', [], {}, { features: 'none' }]) {
      expect(() => parseUsgs(bad)).toThrow(/USGS sent something other/);
    }
  });
});

describe('the GDACS feed', () => {
  it('keeps only events with a usable outline', () => {
    const feed = parseGdacs(fixture('gdacs-events.json'));
    expect(feed.items.map((e) => e.hazard.kind).sort()).toEqual([
      'cyclone', 'flood', 'flood', 'flood',
    ]);
    const storm = feed.items.find((e) => e.hazard.kind === 'cyclone')!;
    expect(storm.hazard.title).toBe('Cyclone Eight');
    expect(storm.hazard.windKph).toBe(120);
    expect(storm.hazard.startedAt).toBe('2026-12-22T06:00:00.000Z');
  });

  it('never follows a link from the feed', () => {
    const event = structuredClone(
      fixture('gdacs-events.json').features.find(
        (f: { properties: { eventtype: string } }) => f.properties.eventtype === 'TC'
      )
    );
    event.properties.url = { geometry: 'https://evil.example/x', report: 'javascript:alert(1)' };
    const [read] = parseGdacs({ features: [event] }).items;
    expect(new URL(read.outlineUrl!).host).toBe('www.gdacs.org');
    expect(new URL(read.hazard.url).host).toBe('www.gdacs.org');
    event.properties.eventid = '1&x=y';
    expect(parseGdacs({ features: [event] })).toEqual({ items: [], skipped: 1 });
  });

  it('reads the three wind bands of a real typhoon and nothing else', () => {
    const bands = parseGdacsOutline(fixture('gdacs-yagi-outline.json'), 'cyclone');
    expect(bands.map((b) => b.level)).toEqual([60, 90, 120]);
    // One outline each. The feed's cone of possible tracks is not wind.
    expect(bands.map((b) => b.polygons.length)).toEqual([1, 1, 1]);
    // Yagi came ashore at Haiphong. Penang never felt it.
    const at = (code: string): LonLat => [site(code).lon, site(code).lat];
    expect(bandAt(at('HPH'), bands)).toBe(120);
    expect(bandAt(at('PEN'), bands)).toBeNull();
  });

  it('packs an outline into the space it has without moving a site', () => {
    const bands = parseGdacsOutline(fixture('gdacs-yagi-outline.json'), 'cyclone');
    const text = packBands(bands, 3900);
    expect(text.length).toBeLessThanOrEqual(3900);
    const back = unpackBands(text);
    expect(back.map((b) => b.level)).toEqual([60, 90, 120]);
    for (const s of sites) {
      expect(bandAt([s.lon, s.lat], back), s.code).toBe(bandAt([s.lon, s.lat], bands));
    }
    expect(packBands(bands, 300).length).toBeLessThanOrEqual(300);
    expect(unpackBands(null)).toEqual([]);
  });
});

describe('geometry', () => {
  it('measures a known distance', () => {
    // London to Paris, city centres: about 344 km.
    expect(distanceKm([-0.1276, 51.5072], [2.3522, 48.8566])).toBeCloseTo(343.6, 0);
  });

  it('works across the date line', () => {
    const box: LonLat[] = [[170, -10], [-170, -10], [-170, 10], [170, 10], [170, -10]];
    expect(insidePolygon([179, 0], [box])).toBe(true);
    expect(insidePolygon([-179, 0], [box])).toBe(true);
    // Not the other way round: the box is 20 degrees wide, not 340.
    expect(insidePolygon([0, 0], [box])).toBe(false);
    expect(insidePolygon([121, 0], [box])).toBe(false);
    // The same box written with longitudes past 180.
    const wide = box.map(([lon, lat]) => [lon < 0 ? lon + 360 : lon, lat] as const);
    expect(insidePolygon([-175, 5], [wide])).toBe(true);
    expect(insidePolygon([121, 0], [wide])).toBe(false);
  });

  it('leaves holes out', () => {
    const outer: LonLat[] = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
    const hole: LonLat[] = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
    expect(insidePolygon([5, 5], [outer, hole])).toBe(false);
    expect(insidePolygon([2, 2], [outer, hole])).toBe(true);
  });

  it('packs and unpacks any line to within a hundredth of a degree', () => {
    const r = seeded(7);
    for (let n = 0; n < 50; n++) {
      const line: LonLat[] = Array.from({ length: r.whole(1, 60) }, () => [
        r.between(-190, 190), r.between(-85, 85),
      ]);
      const back = decodeLine(encodeLine(line));
      expect(back).toHaveLength(line.length);
      back.forEach(([lon, lat], i) => {
        expect(Math.abs(lon - line[i][0])).toBeLessThan(0.0051);
        expect(Math.abs(lat - line[i][1])).toBeLessThan(0.0051);
      });
    }
    expect(() => decodeLine('_')).toThrow(/cut short/);
  });
});

describe('what an event does to a site', () => {
  const quake = (over: Partial<Hazard>): Hazard => ({
    key: 'usgs:test', kind: 'quake', title: 'Test', lat: 32.79, lon: 130.75,
    magnitude: 7, depthKm: 10, windKph: null, alert: null,
    startedAt: '2016-04-15T16:25:06.000Z', updatedAt: '2016-04-15T16:25:06.000Z',
    url: '', bands: [], ...over,
  });

  it('gives an estimate with a range where the science allows one', () => {
    const impact = impactOn(site('KMJ'), quake({}))!;
    expect(numeral(impact.shaking!.mmi)).toBe('VIII');
    expect(impact.days!.likely).toBeGreaterThan(50);
    expect(impact.days!.low).toBeLessThan(impact.days!.likely);
  });

  it('gives no number where it does not', () => {
    // Too large for the equation: every site nearby has to be asked.
    const great = impactOn(site('KMJ'), quake({ magnitude: 9.1 }))!;
    expect(great.days).toBeNull();
    // Wind and water: the outline says a site is inside, not how bad it is.
    const wind = impactOn(site('HPH'), findReplay('gdacs:TC:1001090')!)!;
    expect(wind).toMatchObject({ band: 120, days: null, shaking: null });
  });

  it('ignores what is too small, too far or not felt', () => {
    expect(impactOn(site('KMJ'), quake({ magnitude: 4.9 }))).toBeNull();
    expect(impactOn(site('MAN'), quake({}))).toBeNull();
    expect(impactOn(site('KMJ'), quake({ magnitude: 5, depthKm: 120 }))).toBeNull();
  });

  it('trusts a match made against the full outline', () => {
    const flood = quake({ kind: 'flood', magnitude: null, bands: [] });
    expect(impactOn(site('KMJ'), flood, 0)).toMatchObject({ band: 0, days: null });
    expect(impactOn(site('KMJ'), flood, null)).toBeNull();
  });

  it('lists the closest calls once per site, strongest first', () => {
    const { items } = parseUsgs(fixture('usgs-week.json'));
    const calls = nearMisses(sites, items, 10);
    expect(new Set(calls.map((c) => c.site)).size).toBe(calls.length);
    for (const c of calls) expect(c.mmi).toBeLessThan(TOUCH_MMI);
  });
});

describe('the replays', () => {
  it('are nine real events that each reach at least one site', () => {
    expect(allReplays()).toHaveLength(9);
    for (const replay of allReplays()) {
      expect(sites.some((s) => impactOn(s, replay)), replay.name).toBe(true);
      expect(replay.url).toMatch(/^https:\/\/(earthquake\.usgs\.gov|www\.gdacs\.org)\//);
    }
    expect(findReplay('nothing')).toBeNull();
  });
});
