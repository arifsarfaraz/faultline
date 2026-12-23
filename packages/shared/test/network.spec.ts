import { describe, expect, it } from 'vitest';

import { assess, type Changes } from '../src/engine/disruption.js';
import {
  combine,
  holdingCostUsd,
  lossCurve,
  supplyFacts,
  traceFrom,
  whatHelps,
} from '../src/engine/insight.js';
import {
  indexNetwork,
  NetworkError,
  yearlySpendUsd,
} from '../src/network/index-network.js';
import { sampleNetwork } from '../src/network/sample.js';
import type { Network } from '../src/network/types.js';

const net = indexNetwork(sampleNetwork());

describe('the sample network', () => {
  it('can meet all demand for a year when nothing is wrong', () => {
    // A harmless outage forces the model to run the whole network for a year.
    const network = sampleNetwork();
    network.sites.push({ ...network.sites[0], code: 'SPARE' });
    network.siteItems.push({ site: 'SPARE', item: 'SADDLE', share: 0, weeklyMax: 1 });
    const spare = indexNetwork(network);
    expect(assess(spare, [{ site: 'SPARE', days: 365 }]).lostProfitUsd).toBe(0);
  });

  it('has shares that add up to one for every item', () => {
    for (const item of net.network.items) {
      const total = net.makers.get(item.code)!.reduce((sum, m) => sum + m.share, 0);
      expect(total, item.code).toBeCloseTo(1, 9);
    }
  });

  it('counts parts through every level', () => {
    // 2,780 light bikes at 20 cells and 2,380 strong ones at 40.
    expect(net.weeklyUse.get('CELL')).toBe(2780 * 20 + 2380 * 40);
    // One chip in the battery board, one in the motor board, one in the display.
    expect(net.weeklyUse.get('CHIP')).toBe(5160 * 3);
  });

  it('shows the pattern Ford found: the worst site is a cheap supplier', () => {
    const suppliers = net.network.sites.filter((s) => s.kind === 'supplier');
    const loss = (code: string, days: number) =>
      assess(net, [{ site: code, days }]).lostProfitUsd;
    const worst = suppliers.reduce((a, b) =>
      loss(b.code, b.recoverDays) > loss(a.code, a.recoverDays) ? b : a
    );
    const bySpend = [...suppliers].sort(
      (a, b) => yearlySpendUsd(net, b.code) - yearlySpendUsd(net, a.code)
    );
    expect(worst.code).toBe('KMJ');
    expect(bySpend.indexOf(worst)).toBeGreaterThan(suppliers.length / 2);
  });
});

describe('checking a network', () => {
  const broken = (change: (n: Network) => void) => {
    const network = sampleNetwork();
    change(network);
    try {
      indexNetwork(network);
    } catch (error) {
      return (error as NetworkError).problems.join(' ');
    }
    return 'no problem found';
  };

  it.each<[string, (n: Network) => void, RegExp]>([
    ['a site listed twice', (n) => n.sites.push(n.sites[0]), /KMJ is listed twice/],
    ['a position off the map', (n) => (n.sites[0].lat = 132), /not on the map/],
    ['a part nobody makes', (n) => (n.siteItems = n.siteItems.filter((l) => l.item !== 'CHIP')), /Nothing makes Microcontroller/],
    ['a part nobody uses', (n) => (n.bom = n.bom.filter((l) => l.child !== 'SADDLE')), /Nothing uses Saddle/],
    ['a link to nowhere', (n) => n.bom.push({ parent: 'CITY', child: 'GHOST', quantity: 1 }), /Unknown child item GHOST/],
    ['a quantity of zero', (n) => (n.bom[0].quantity = 0), /quantity of .* above zero/],
    ['a loop', (n) => n.bom.push({ parent: 'CHIP', child: 'BMS', quantity: 1 }), /need each other in a loop/],
    ['a product without demand', (n) => (n.items[0].weeklyDemand = 0), /needs weekly demand/],
  ])('names %s', (_, change, expected) => {
    expect(broken(change)).toMatch(expected);
  });
});

describe('insight', () => {
  it('knows how far others can cover for a site', () => {
    const [chip] = supplyFacts(net, 'KMJ');
    expect(chip).toMatchObject({ share: 1, others: 0, stockDays: 14 });
    const alloy = supplyFacts(net, 'TXG').find((f) => f.item.code === 'FRAME-A')!;
    expect(alloy.share).toBe(0.55);
    expect(alloy.others).toBeCloseTo(0.6, 2);
  });

  it('draws every path from a site to the products, always left to right', () => {
    const { layers, links } = traceFrom(net, ['KMJ']);
    const column = new Map(layers.flatMap((l, i) => l.map((code) => [code, i] as const)));
    expect(layers[0]).toEqual(['CHIP']);
    expect(layers.at(-1)).toHaveLength(5);
    for (const { from, to } of links) {
      expect(column.get(from)!).toBeLessThan(column.get(to)!);
    }
  });

  it('draws a curve that starts where cover ends', () => {
    const { points, coverDays } = lossCurve(net, 'KMJ', 120);
    expect(coverDays).toBeCloseTo(30.5, 1);
    for (const p of points) {
      if (p.days <= coverDays!) expect(p.lossUsd).toBe(0);
      if (p.days > coverDays! + 0.1) expect(p.lossUsd).toBeGreaterThan(0);
    }
  });

  it('ranks what helps, and never recommends what does nothing', () => {
    const outages = [{ site: 'KMJ', days: 72 }];
    const base = assess(net, outages);
    const options = whatHelps(net, outages, { base });
    expect(options.length).toBeGreaterThan(2);
    for (let i = 1; i < options.length; i++) {
      expect(options[i].savedUsd).toBeLessThanOrEqual(options[i - 1].savedUsd);
    }
    for (const option of options) {
      const after = assess(net, outages, option.changes);
      expect(base.lostProfitUsd - after.lostProfitUsd).toBeCloseTo(option.savedUsd, 4);
      expect(option.savedUsd).toBeGreaterThan(0);
    }
    expect(whatHelps(net, [{ site: 'KMJ', days: 5 }])).toEqual([]);
  });

  it('puts the cheaper of two equal savings first', () => {
    const outages = [{ site: 'TXG', days: 21 }];
    const costs = whatHelps(net, outages)
      .filter((o) => o.kind === 'stock')
      .map((o) => [Math.round(o.savedUsd), o.yearlyCostUsd!]);
    const ties = costs.filter(([saved]) => saved === costs[0][0]);
    expect(ties.length).toBeGreaterThan(1);
    expect(ties.map((t) => t[1])).toEqual(ties.map((t) => t[1]).sort((a, b) => a - b));
  });

  it('builds a plan one step at a time, and each step pays what it promised', () => {
    const outages = [{ site: 'KMJ', days: 72 }];
    let changes: Changes = {};
    let loss = assess(net, outages).lostProfitUsd;
    let steps = 0;
    for (; loss > 0 && steps < 12; steps++) {
      const [best] = whatHelps(net, outages, { changes });
      if (!best) break;
      changes = combine(changes, best.changes);
      const after = assess(net, outages, changes).lostProfitUsd;
      expect(loss - after).toBeCloseTo(best.savedUsd, 3);
      expect(after).toBeLessThan(loss);
      loss = after;
    }
    expect(steps).toBeGreaterThan(2);
    expect(loss).toBe(0);
    // A second maker is offered once for each item, not again and again.
    const backedUp = changes.backups!.map((b) => b.item);
    expect(new Set(backedUp).size).toBe(backedUp.length);
  });

  it('adds up two sets of changes', () => {
    const backup = { item: 'CHIP', share: 0.5, fromDay: 14 };
    expect(
      combine(
        { extraStockDays: { CHIP: 7 }, recoverSooner: { KMJ: 7 } },
        { extraStockDays: { CHIP: 7, CELL: 7 }, backups: [backup] }
      )
    ).toEqual({
      extraStockDays: { CHIP: 14, CELL: 7 },
      recoverSooner: { KMJ: 7 },
      backups: [backup],
    });
  });

  it('orders each column so that fewer lines cross', () => {
    const crossings = (layers: string[][], links: { from: string; to: string }[]) => {
      const at = new Map(layers.flatMap((l, c) => l.map((code, r) => [code, [c, r - l.length / 2]] as const)));
      let count = 0;
      for (const a of links) {
        for (const b of links) {
          const [a1, a2, b1, b2] = [a.from, a.to, b.from, b.to].map((code) => at.get(code)!);
          if (a1[0] !== b1[0] || a2[0] !== b2[0]) continue;
          if (a1[1] < b1[1] && a2[1] > b2[1]) count++;
        }
      }
      return count;
    };
    let saved = 0;
    for (const { code } of net.network.sites) {
      const { layers, links } = traceFrom(net, [code]);
      const place = new Map(net.order.map((item, i) => [item.code, i]));
      const plain = layers.map((l) => [...l].sort((a, b) => place.get(a)! - place.get(b)!));
      const fewer = crossings(plain, links) - crossings(layers, links);
      expect(fewer).toBeGreaterThanOrEqual(0);
      expect(layers.map((l) => [...l].sort())).toEqual(plain.map((l) => [...l].sort()));
      saved += fewer;
    }
    expect(saved).toBeGreaterThan(20);
  });

  it('prices a week of chips by hand', () => {
    // 15,480 chips a week at $1.90, held for a year at 20%.
    expect(holdingCostUsd(net, 'CHIP', 7)).toBeCloseTo(15480 * 1.9 * 0.2, 6);
  });
});
