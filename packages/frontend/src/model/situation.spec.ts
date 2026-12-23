import {
  assess,
  indexNetwork,
  sampleNetwork,
  type IncidentRecord,
} from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

import {
  dayZeroOf,
  readSituation,
  supplyFlow,
  type KnownHazard,
} from './situation';

const net = indexNetwork(sampleNetwork());

const quake = (change: Partial<KnownHazard> = {}): KnownHazard => ({
  key: 'usgs:a',
  kind: 'quake',
  title: '14 km E of Kumamoto, Japan',
  lat: 32.7906,
  lon: 130.7543,
  magnitude: 7,
  depthKm: 10,
  windKph: null,
  alert: null,
  startedAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  url: 'https://earthquake.usgs.gov/earthquakes/eventpage/a',
  bands: [],
  ...change,
});

const incident = (change: Partial<IncidentRecord> = {}): IncidentRecord => ({
  id: 'i1',
  key: 'live|usgs:a|KMJ',
  isDrill: false,
  hazardKey: 'usgs:a',
  hazardKind: 'quake',
  hazardTitle: '14 km E of Kumamoto, Japan',
  hazardAt: new Date('2026-12-01T00:00:00Z'),
  hazardUrl: 'https://earthquake.usgs.gov/earthquakes/eventpage/a',
  hazardLat: 32.7906,
  hazardLon: 130.7543,
  magnitude: 7,
  depthKm: 10,
  siteCode: 'KMJ',
  siteName: 'Kumamoto chip plant',
  distanceKm: 13.6,
  mmi: 7.7,
  band: null,
  daysLow: 32,
  daysLikely: 72,
  daysHigh: 112,
  lossLowUsd: 0.2e6,
  lossLikelyUsd: 9.8e6,
  lossHighUsd: 21.6e6,
  coverDays: 30.5,
  decideByDay: 12.7,
  lossIfWaitUsd: 15e6,
  daysConfirmed: null,
  lossConfirmedUsd: null,
  status: 'open',
  ownerProfileId: 'p1',
  ownerName: 'Maya',
  version: 1,
  openedAt: new Date('2026-12-01T01:00:00Z'),
  updatedAt: new Date('2026-12-01T01:00:00Z'),
  closedAt: null,
  ...change,
});

const lossFor = (days: number) =>
  assess(net, [{ site: 'KMJ', days }]).lostProfitUsd;

describe('the situation', () => {
  it('uses the site’s answer instead of the estimate once there is one', () => {
    const before = readSituation(net, [quake()], [incident()]);
    expect(before.together!.likely).toBeCloseTo(9.8e6, -5);
    const after = readSituation(
      net,
      [quake()],
      [incident({ status: 'confirmed', daysConfirmed: 45 })]
    );
    expect(after.together).toEqual({
      low: lossFor(45),
      likely: lossFor(45),
      high: lossFor(45),
    });
  });

  describe('with aftershocks', () => {
    // Close to the plant, so its own estimate is long: 35 days.
    const aftershock = (startedAt: string) =>
      quake({ key: 'usgs:b', magnitude: 5.7, lat: 32.88, lon: 130.84, startedAt });
    const answer = incident({
      status: 'confirmed',
      daysConfirmed: 10,
      confirmedAt: new Date('2026-12-03T00:00:00Z'),
    });
    const siteIn = (hazards: KnownHazard[], incidents: IncidentRecord[]) =>
      readSituation(net, hazards, incidents).touched.find(
        (t) => t.site.code === 'KMJ'
      )!;

    it('keeps the site’s answer over a weaker one that came before it', () => {
      const before = aftershock('2026-12-02T00:00:00Z');
      expect(siteIn([before], []).estimate.days!.likely).toBeGreaterThan(10);
      const kept = siteIn([quake(), before], [answer]);
      expect(kept.hazard.key).toBe('usgs:a');
      expect(kept.estimate.days!.likely).toBe(10);
      // Also when the main shock has already left the feed.
      expect(siteIn([before], [answer]).estimate.days!.likely).toBe(10);
    });

    it('asks again when one strikes after the answer', () => {
      const later = aftershock('2026-12-04T00:00:00Z');
      expect(siteIn([quake(), later], [answer]).hazard.key).toBe('usgs:b');
    });

    it('asks again when a stronger one is not what the answer was about', () => {
      const small = incident({ ...answer, daysLow: 0, daysLikely: 3, daysHigh: 9 });
      const before = aftershock('2026-12-02T00:00:00Z');
      expect(siteIn([quake(), before], [small]).hazard.key).toBe('usgs:b');
    });

    it('stays closed after closing, whatever came before', () => {
      const closed = incident({
        status: 'closed',
        closedAt: new Date('2026-12-03T00:00:00Z'),
      });
      const before = aftershock('2026-12-02T00:00:00Z');
      expect(siteIn([quake(), before], [closed]).state).toBe('handled');
      const later = aftershock('2026-12-04T00:00:00Z');
      expect(siteIn([quake(), later], [closed]).state).toBe('exposed');
    });
  });

  it('keeps an open incident when its event no longer reaches the site', () => {
    // First records change: this one was revised to 4.9.
    const { touched } = readSituation(net, [quake({ magnitude: 4.9 })], [incident()]);
    expect(touched.map((t) => t.site.code)).toEqual(['KMJ']);
    expect(touched[0].estimate.days!.likely).toBe(72);
  });

  it('leaves an outage out of the total once its days are over', () => {
    const confirmed = incident({ status: 'confirmed', daysConfirmed: 45 });
    const on = (day: string) =>
      readSituation(net, [], [confirmed], Date.parse(`${day}T00:00:00Z`));
    expect(on('2027-01-14').together!.likely).toBe(lossFor(45));
    const later = on('2027-01-16');
    expect(later.together).toBeNull();
    // Nobody has said it is back, so it stays on the list.
    expect(later.touched[0]).toMatchObject({ state: 'unknown', isOverdue: true });
  });

  it('names one last day to act only when one event stopped them all', () => {
    const hsinchu = quake({ key: 'usgs:h', lat: 24.72, lon: 120.97 });
    const alone = readSituation(net, [hsinchu], []);
    expect(alone.touched.length).toBeGreaterThan(2);
    expect(alone.deadline!.decideByDay).toBeGreaterThan(0);
    expect(alone.deadline!.waitUsd).toBeGreaterThan(alone.together!.likely * 1.01);
    expect(readSituation(net, [hsinchu, quake()], []).deadline).toBeNull();
  });

  it('starts the clock at an earthquake, never where a storm was born', () => {
    expect(dayZeroOf(quake())).toBe('2026-12-01T00:00:00Z');
    expect(dayZeroOf(quake({ kind: 'cyclone' }))).toBeNull();
    expect(dayZeroOf(quake({ day: '2016-04-16' }))).toBeNull();
  });

  it('names storms and floods whose area it could not read', () => {
    const storm = quake({ key: 'gdacs:TC:1', kind: 'cyclone', magnitude: null });
    expect(readSituation(net, [{ ...storm, matches: null }], []).unread).toHaveLength(1);
    expect(readSituation(net, [{ ...storm, matches: {} }], []).unread).toEqual([]);
    expect(readSituation(net, [quake()], []).unread).toEqual([]);
  });

  it('remembers an open incident after its event has left the feed', () => {
    const { touched, together } = readSituation(
      net,
      [],
      [incident({ status: 'confirmed', daysConfirmed: 60 })]
    );
    expect(touched.map((t) => t.site.code)).toEqual(['KMJ']);
    expect(together!.likely).toBe(lossFor(60));
    expect(
      readSituation(net, [], [incident({ status: 'closed' })]).touched
    ).toEqual([]);
  });

  it('stops counting a site once its incident is closed', () => {
    const { touched, together } = readSituation(
      net,
      [quake()],
      [incident({ status: 'closed' })]
    );
    expect(touched[0].state).toBe('handled');
    expect(together).toBeNull();
  });

  it('counts a site once, for the event that hits it hardest', () => {
    const weaker = quake({ key: 'usgs:b', magnitude: 5.6 });
    const { touched } = readSituation(net, [weaker, quake()], []);
    const hits = touched.filter((t) => t.site.code === 'KMJ');
    expect(hits).toHaveLength(1);
    expect(hits[0].hazard.key).toBe('usgs:a');
  });

  it('says it does not know rather than nothing at all', () => {
    const { touched, together } = readSituation(
      net,
      [quake({ magnitude: 8.8 })],
      []
    );
    expect(touched.find((t) => t.site.code === 'KMJ')!.state).toBe('unknown');
    expect(together).toBeNull();
  });

  it('works out several sites together, not one by one', () => {
    const { outages, together } = readSituation(
      net,
      [quake({ lat: 24.6, lon: 121, magnitude: 7.3, depthKm: 15 })],
      []
    );
    expect(outages.length).toBeGreaterThan(2);
    expect(together!.likely).toBe(assess(net, outages).lostProfitUsd);
    expect(together!.low).toBeLessThanOrEqual(together!.likely);
    expect(together!.high).toBeGreaterThanOrEqual(together!.likely);
  });
});

describe('the way parts travel', () => {
  it('runs from the site to the assembly plants, and names each pair once', () => {
    const flows = supplyFlow(net, 'KMJ');
    const pairs = flows.map((f) => `${f.from}>${f.to}`);
    expect(new Set(pairs).size).toBe(pairs.length);
    expect(flows.filter((f) => f.step === 1).every((f) => f.from === 'KMJ')).toBe(true);
    expect(flows.some((f) => f.to === 'HPH')).toBe(true);
    expect(flows.some((f) => f.to === 'AGD')).toBe(true);
  });
});
