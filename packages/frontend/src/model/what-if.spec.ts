import {
  allReplays,
  findReplay,
  impactOn,
  indexNetwork,
  lostProfit,
  sampleNetwork,
  whatHelps,
} from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

import { readSituation } from './situation';
import {
  changesOf,
  EMPTY,
  evaluate,
  fromParams,
  planFor,
  toParams,
  withOption,
  type WhatIf,
} from './what-if';

const net = indexNetwork(sampleNetwork());
const roundTrip = (state: WhatIf) =>
  fromParams(new URLSearchParams(toParams(state)), net);

describe('a what-if link', () => {
  it('carries everything that was set', () => {
    const state: WhatIf = {
      quake: { lon: 120.97, lat: -24.8, magnitude: 7.3, depthKm: 15 },
      stops: { KMJ: 45, HPH: 0 },
      stock: { 'FRAME-A': 14 },
      second: ['CHIP', 'PACK-S'],
      sooner: { KMJ: 7 },
    };
    expect(roundTrip(state)).toEqual(state);
    expect(roundTrip(EMPTY)).toEqual(EMPTY);
  });

  it('leaves out what it does not know, and holds numbers to their limits', () => {
    const read = (text: string) => fromParams(new URLSearchParams(text), net);
    expect(read('stop=NOPE.10_KMJ.9999&stock=CHIP.-4_CELL.3&second=X_CHIP_CHIP')).toEqual({
      ...EMPTY,
      stops: { KMJ: 3650 },
      stock: { CELL: 3 },
      second: ['CHIP'],
    });
    for (const quake of ['', '1_2_3', '200_10_7_10', 'a_b_c_d', '1e9_0_7_10', '10_20_NaN_5']) {
      expect(read(`quake=${quake}`).quake).toBeNull();
    }
    expect(read('quake=130_32_9.5_900').quake).toEqual({
      lon: 130, lat: 32, magnitude: 7.9, depthKm: 100,
    });
    expect(read('stop=__proto__.5_constructor.5').stops).toEqual({});
  });
});

describe('evaluate', () => {
  const kumamoto = findReplay('usgs:us20005iis')!;
  const quake = {
    lon: kumamoto.lon,
    lat: kumamoto.lat,
    magnitude: kumamoto.magnitude!,
    depthKm: kumamoto.depthKm!,
  };

  it('agrees with the replay of the same earthquake', () => {
    const { down, atStakeUsd, range } = evaluate(net, { ...EMPTY, quake });
    const site = net.site.get('KMJ')!;
    const { days } = impactOn(site, kumamoto)!;
    expect(down.map((d) => d.site.code)).toEqual(['KMJ']);
    expect(down[0].days).toEqual(days);
    const loss = (d: number) => lostProfit(net, [{ site: 'KMJ', days: d }]);
    expect(atStakeUsd).toBeCloseTo(loss(days!.likely), 4);
    expect(range!.low).toBeCloseTo(loss(days!.low), 4);
    expect(range!.high).toBeCloseTo(loss(days!.high), 4);
  });

  it('keeps the range when something is prepared', () => {
    const prepared = { ...EMPTY, quake, stock: { CHIP: 14 }, second: ['CHIP'] };
    const { after, range } = evaluate(net, prepared);
    expect(after.lostProfitUsd).toBe(0);
    // Enough for the likely days, not for the worst ones.
    expect(range!.high).toBeGreaterThan(3e6);
    const days = evaluate(net, { ...EMPTY, quake }).down[0].days.high;
    expect(range!.high).toBeCloseTo(
      lostProfit(net, [{ site: 'KMJ', days }], changesOf(prepared)),
      4
    );
  });

  it('gives the same figure as the event it was opened from', () => {
    for (const replay of allReplays()) {
      const { outages, together } = readSituation(net, [replay], []);
      if (!together) continue;
      const state = fromParams(new URLSearchParams(planFor(outages)), net);
      expect(evaluate(net, state).atStakeUsd, replay.name).toBeCloseTo(together.likely, 4);
    }
  });

  it('lets a set number of days win over the shaking, zero included', () => {
    const set = evaluate(net, { ...EMPTY, quake, stops: { KMJ: 45 } });
    expect(set.down[0]).toMatchObject({ isSet: true, days: { likely: 45 } });
    expect(set.range).toBeNull();
    const spared = evaluate(net, { ...EMPTY, quake, stops: { KMJ: 0 } });
    expect(spared.outages).toEqual([]);
    expect(spared.atStakeUsd).toBe(0);
  });

  it('gives back exactly what each suggestion promised', () => {
    let state: WhatIf = { ...EMPTY, stops: { KMJ: 72 } };
    const atStake = evaluate(net, state).atStakeUsd;
    let steps = 0;
    for (let loss = atStake; loss > 0; steps++) {
      const { after, outages } = evaluate(net, state);
      const [best] = whatHelps(net, outages, {
        changes: changesOf(state),
        base: after,
      });
      state = withOption(state, best);
      const next = evaluate(net, state);
      loss = next.after.lostProfitUsd;
      expect(after.lostProfitUsd - loss).toBeCloseTo(best.savedUsd, 3);
      // Preparing does not change what was at stake.
      expect(next.atStakeUsd).toBeCloseTo(atStake, 4);
    }
    expect(steps).toBeGreaterThan(1);
  });

  it('costs nothing when nothing happens', () => {
    const { atStakeUsd, after, down, window } = evaluate(net, EMPTY);
    expect(atStakeUsd).toBe(0);
    expect(after.lostProfitUsd).toBe(0);
    expect(down).toEqual([]);
    expect(window).toBeNull();
  });
});
