import { readFileSync } from 'node:fs';

import type { SqlClient } from '@microsoft/fabric-user-data-functions';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { utc } from '../src/db.js';
import { refreshFeeds } from '../src/feeds.js';

const fixture = (name: string) =>
  readFileSync(
    new URL(`../../shared/test/fixtures/${name}`, import.meta.url),
    'utf8'
  );

type Call = { statement: string; params: Record<string, unknown> };

/** Remembers what was asked and grants a lease on the sources given. */
function fakeSql(leases: string[], breaksOn?: string) {
  const calls: Call[] = [];
  const sql: SqlClient = {
    async query(statement, params = {}) {
      calls.push({ statement, params });
      const rows = statement.includes('FROM Sites')
        ? [[JSON.stringify([
            { code: 'HPH', lat: 20.84, lon: 106.69 },
            { code: 'PEN', lat: 5.33, lon: 100.29 },
          ])]]
        : [[null]];
      return { columns: [], rows };
    },
    async execute(statement, params = {}) {
      calls.push({ statement, params });
      if (breaksOn && statement.includes(breaksOn)) throw new Error('Deadlock.');
      const isLease = statement.includes('leaseUntil = DATEADD');
      return {
        rowsAffected: isLease && !leases.includes(String(params.source)) ? 0 : 1,
      };
    },
  };
  const stored = (source: string) =>
    calls.find((c) => c.statement.includes('MERGE') && c.params.source === source);
  const failed = (source: string) =>
    calls.find((c) => c.statement.includes("status = 'failed'") && c.params.source === source);
  return { sql, stored, failed };
}

/** Answers by address. A function may throw, as a broken connection does. */
function fakeInternet(answers: Record<string, () => Response>) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    const match = Object.keys(answers).find((part) => url.includes(part));
    if (!match) throw new Error(`Unexpected address ${url}`);
    return answers[match]();
  });
  return asked;
}

const ok = (body: string) => () => new Response(body, { status: 200 });
const timeout = () => {
  throw new DOMException('Too slow', 'TimeoutError');
};

afterEach(() => vi.unstubAllGlobals());

describe('refreshing the feeds', () => {
  it('stores both, matching sites against the full storm outline', async () => {
    fakeInternet({
      'usgs.gov': ok(fixture('usgs-week.json')),
      geteventlist: ok(fixture('gdacs-events.json')),
      getgeometry: ok(fixture('gdacs-yagi-outline.json')),
    });
    const { sql, stored } = fakeSql(['usgs', 'gdacs']);
    await refreshFeeds(sql);
    const quakes = JSON.parse(String(stored('usgs')!.params.events));
    expect(quakes).toHaveLength(99);
    expect(quakes[0]).not.toHaveProperty('bands');
    const events = JSON.parse(String(stored('gdacs')!.params.events));
    const storm = events.find((e: { kind: string }) => e.kind === 'cyclone');
    expect(JSON.parse(storm.matches)).toEqual({ HPH: 120 });
    expect(storm.outline.length).toBeLessThanOrEqual(3900);
  });

  it('does not ask again while the last answer is fresh', async () => {
    const asked = fakeInternet({});
    const { sql, stored, failed } = fakeSql([]);
    await refreshFeeds(sql);
    expect(asked).toEqual([]);
    expect(stored('usgs') ?? failed('usgs')).toBeUndefined();
  });

  it.each([
    ['times out', timeout, 'USGS did not answer within 8 seconds.'],
    ['is down', () => new Response('', { status: 503 }), 'USGS answered with error 503.'],
    ['sends a web page', ok('<html>'), 'USGS sent something that could not be read.'],
    ['changes its format', ok('{"items":[]}'), 'USGS sent something other than an event list.'],
  ])('says so when one feed %s, and still stores the other', async (_, answer, message) => {
    fakeInternet({
      'usgs.gov': answer,
      geteventlist: ok(fixture('gdacs-events.json')),
      getgeometry: ok(fixture('gdacs-yagi-outline.json')),
    });
    const { sql, stored, failed } = fakeSql(['usgs', 'gdacs']);
    await refreshFeeds(sql);
    expect(failed('usgs')!.params.message).toBe(message);
    // The last good events stay in place.
    expect(stored('usgs')).toBeUndefined();
    expect(stored('gdacs')).toBeDefined();
  });

  const quakes = JSON.parse(fixture('usgs-week.json')).features;
  const storms = JSON.parse(fixture('gdacs-events.json')).features;
  it.each([
    ['usgs', 'an empty list', { features: [] }, 'USGS sent no earthquakes, which never happens.'],
    ['usgs', 'only broken records', { features: [null, {}] }, 'USGS sent 2 records and none could be read.'],
    ['gdacs', 'only broken records', { features: [null, {}, 1] }, 'GDACS sent 3 records and none could be read.'],
  ])('keeps the last good events when %s sends %s', async (source, _, list, message) => {
    fakeInternet({ 'usgs.gov': ok(JSON.stringify(list)), geteventlist: ok(JSON.stringify(list)) });
    const { sql, stored, failed } = fakeSql([source]);
    await refreshFeeds(sql);
    expect(stored(source)).toBeUndefined();
    expect(failed(source)!.params.message).toBe(message);
  });

  it('accepts that no storm, flood or volcano is active', async () => {
    const other = { ...storms[0], properties: { ...storms[0].properties, eventtype: 'EQ' } };
    fakeInternet({ geteventlist: ok(JSON.stringify({ features: [other] })) });
    const { sql, stored } = fakeSql(['gdacs']);
    await refreshFeeds(sql);
    expect(stored('gdacs')!.params.count).toBe(0);
  });

  it('keeps the strongest when a week has more than the screens can read', async () => {
    // The week of 11 March 2011 had 1,502, and the main shock came first.
    const many = Array.from({ length: 1502 }, (_, i) => ({
      ...quakes[0],
      id: `test${i}`,
      properties: { ...quakes[0].properties, mag: i === 1501 ? 9.1 : 4.5 + (i % 20) / 10 },
    }));
    fakeInternet({ 'usgs.gov': ok(JSON.stringify({ features: many })) });
    const { sql, stored } = fakeSql(['usgs']);
    await refreshFeeds(sql);
    const kept: { magnitude: number }[] = JSON.parse(String(stored('usgs')!.params.events));
    expect(kept).toHaveLength(900);
    expect(kept[0].magnitude).toBe(9.1);
    expect(Math.min(...kept.map((k) => k.magnitude))).toBeGreaterThan(5);
    expect(stored('usgs')!.params.message).toBe('The strongest 900 of 1,502 earthquakes are kept.');
  });

  it('records a failure to write as well', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeInternet({ 'usgs.gov': ok(fixture('usgs-week.json')) });
    const { sql, failed } = fakeSql(['usgs'], 'MERGE');
    await refreshFeeds(sql);
    expect(failed('usgs')!.params.message).toBe('Something went wrong on our side.');
  });

  it.each([
    ['cannot be read', timeout],
    ['has no area in it', ok('{"features":[]}')],
  ])('keeps the stored outline when a new one %s, and says so', async (_, answer) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeInternet({
      geteventlist: ok(fixture('gdacs-events.json')),
      getgeometry: answer,
    });
    const { sql, stored } = fakeSql(['gdacs']);
    await refreshFeeds(sql);
    const { events, message } = stored('gdacs')!.params;
    expect(JSON.parse(String(events)).every((e: { keepOutline: boolean }) => e.keepOutline)).toBe(true);
    expect(message).toMatch(/^4 of 4 outlines could not be read/);
  });
});

describe('times from the database', () => {
  it('are read as UTC whatever the server says about zones', () => {
    expect(utc('2026-12-23T00:31:39.157')).toBe('2026-12-23T00:31:39.157Z');
    expect(utc('2026-12-23T00:31:39.1571234Z')).toBe('2026-12-23T00:31:39.157Z');
    expect(utc('2026-12-23T06:01:39+05:30')).toBe('2026-12-23T00:31:39.000Z');
  });
});
