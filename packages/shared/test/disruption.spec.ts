import { describe, expect, it } from 'vitest';

import {
  actionWindow,
  assess,
  daysUntilLoss,
  lostProfit,
  type Changes,
  type Outage,
} from '../src/engine/disruption.js';
import { indexNetwork } from '../src/network/index-network.js';
import { sampleNetwork } from '../src/network/sample.js';
import type { Network } from '../src/network/types.js';
import { solveWithHighs, type PlainProgram } from './highs.js';
import { CASES, seeded, type Random } from './random.js';

describe('the disruption model', () => {
  it('loses nothing when nothing is down', () => {
    const net = indexNetwork(sampleNetwork());
    expect(assess(net, []).lostProfitUsd).toBe(0);
    expect(assess(net, [{ site: 'KMJ', days: 0 }]).lostProfitUsd).toBe(0);
  });

  it('matches a case worked out by hand', () => {
    // One bike a day, one chip each, one chip maker, no other stock.
    // 10 days of chips, 25 days down: 15 bikes lost at $100.
    const net = indexNetwork(tiny({ chipStockDays: 10 }));
    const a = assess(net, [{ site: 'CHIPS', days: 25 }]);
    expect(a.lostProfitUsd).toBeCloseTo(1500, 6);
    expect(a.coverDays).toBeCloseTo(10, 6);
    expect(a.products[0].lostUnits).toBeCloseTo(15, 6);
    expect(a.stockValue[0].usdPerDay).toBeCloseTo(100, 6);
  });

  it('uses a backup supplier only once it has started', () => {
    // As above, plus a backup at half volume from day 5. By day 25 it has made
    // 10 chips, so 5 bikes are lost instead of 15.
    const net = indexNetwork(tiny({ chipStockDays: 10 }));
    const backups = [{ item: 'CHIP', share: 0.5, fromDay: 5 }];
    const a = assess(net, [{ site: 'CHIPS', days: 25 }], { backups });
    expect(a.lostProfitUsd).toBeCloseTo(500, 6);
    // Stock lasts until 10 + 0.5 (t - 5) = t, which is day 15.
    expect(a.coverDays).toBeCloseTo(15, 6);
  });

  it('cannot use parts before they are made', () => {
    // A is down 10 days, B is down 30. With no stock, sales need both.
    const net = indexNetwork(twoParts());
    const a = assess(net, [
      { site: 'SITE-A', days: 10 },
      { site: 'SITE-B', days: 30 },
    ]);
    expect(a.lostProfitUsd).toBeCloseTo(30 * 100, 6);
    expect(a.coverDays).toBeCloseTo(0, 6);
  });

  it('counts the longer outage when two events hit one site', () => {
    const net = indexNetwork(tiny({ chipStockDays: 10 }));
    for (const days of [[25, 12], [12, 25]]) {
      const outages = days.map((d) => ({ site: 'CHIPS', days: d }));
      expect(assess(net, outages).lostProfitUsd).toBeCloseTo(1500, 6);
    }
  });

  it('calls a site covered for good when others can carry its load', () => {
    const net = indexNetwork(tiny({ chipStockDays: 0, secondMaker: 1.2 }));
    expect(daysUntilLoss(net, [{ site: 'CHIPS', days: Infinity }])).toBeNull();
    expect(assess(net, [{ site: 'CHIPS', days: 90 }]).lostProfitUsd).toBe(0);
  });

  it(`agrees with HiGHS on ${CASES} random networks`, async () => {
    let withLoss = 0;
    let staggered = 0;
    let plants = 0;
    for (let seed = 1; seed <= CASES; seed++) {
      const r = seeded(seed * 7919);
      const network = randomNetwork(r);
      const outages = randomOutages(r, network);
      const changes = randomChanges(r, network, outages);
      const net = indexNetwork(network);
      const ours = assess(net, outages, changes);
      const program = inOriginalUnits(network, outages, changes);
      const theirs = program
        ? await solveWithHighs(program)
        : { status: 'Optimal', value: 0 };
      expect(theirs.status, `seed ${seed}`).toBe('Optimal');
      expect(lostProfit(net, outages, changes)).toBe(ours.lostProfitUsd);
      const scale = 1 + ours.plannedProfitUsd;
      expect(
        Math.abs(ours.lostProfitUsd - theirs.value) / scale,
        `seed ${seed}: ours ${ours.lostProfitUsd}, HiGHS ${theirs.value}`
      ).toBeLessThan(1e-6);
      if (theirs.value > 1) withLoss++;
      if (new Set(outages.map((o) => o.days)).size > 1) staggered++;
      if (network.sites.some((s) => s.weeklyLimit)) plants++;
    }
    // The cases must be interesting ones.
    expect(withLoss).toBeGreaterThan(CASES * 0.4);
    expect(staggered).toBeGreaterThan(CASES * 0.2);
    expect(plants).toBeGreaterThan(CASES * 0.2);
  });

  it('works out by hand what it costs to wait', () => {
    // Two bikes need the same chip: one a day of each, at $100 and $300.
    // 10 days of chips for both is 20 chips. The chip maker is down 20 days.
    // Act now: keep all 20 chips for the dear bike, lose 20 cheap ones, $2,000.
    // Wait: both sell for 10 days, then neither, 10 x $400 = $4,000.
    // Chips must be held back from the first day, so the deadline is day 0.
    const net = indexNetwork(twoBikes());
    const outages = [{ site: 'CHIPS', days: 20 }];
    const window = actionWindow(net, outages)!;
    expect(window.coverDays).toBeCloseTo(10, 6);
    expect(window.actNowUsd).toBeCloseTo(2000, 4);
    expect(window.waitUsd).toBeCloseTo(4000, 0);
    expect(window.decideByDay).toBeLessThan(0.2);
    // Down only 12 days: 4 chips short. Selling both until day 8 leaves 4 chips
    // for the 4 dear bikes still to come, so day 8 is the last safe day.
    const short = actionWindow(net, [{ site: 'CHIPS', days: 12 }])!;
    expect(short.actNowUsd).toBeCloseTo(400, 4);
    expect(short.decideByDay).toBeGreaterThan(7.9);
    expect(short.decideByDay).toBeLessThan(8.2);
  });

  it(`agrees with HiGHS on the cost of waiting, ${CASES} random networks`, async () => {
    let costly = 0;
    let checked = 0;
    for (let seed = 1; seed <= CASES; seed++) {
      const r = seeded(seed * 15485863);
      const { network, maker } = withSharedPart(r, randomNetwork(r));
      const outages = [{ site: maker, days: r.whole(20, 120) }];
      const changes = randomChanges(r, network, outages);
      const net = indexNetwork(network);
      const base = assess(net, outages, changes);
      if (base.coverDays === null || base.coverDays < 0.5) continue;
      const actFromDay = base.coverDays * r.between(0.1, 0.99);
      const ours = lostProfit(net, outages, changes, { actFromDay });
      const theirs = await solveWithHighs(
        inOriginalUnits(network, outages, changes, actFromDay)!
      );
      expect(theirs.status, `seed ${seed}`).toBe('Optimal');
      expect(
        Math.abs(ours - theirs.value) / (1 + base.plannedProfitUsd),
        `seed ${seed}: ours ${ours}, HiGHS ${theirs.value}`
      ).toBeLessThan(1e-6);
      expect(ours).toBeGreaterThanOrEqual(base.lostProfitUsd - 1);
      checked++;
      if (ours > base.lostProfitUsd * 1.01) costly++;
    }
    // The cases must be ones where waiting really does cost something.
    expect(checked).toBeGreaterThan(CASES * 0.3);
    expect(costly).toBeGreaterThan(CASES * 0.1);
  });

  it('starts to lose sales exactly when it says it will', () => {
    for (let seed = 1; seed <= CASES; seed++) {
      const r = seeded(seed * 104729);
      const network = randomNetwork(r);
      const net = indexNetwork(network);
      const outages = randomOutages(r, network);
      const changes = randomChanges(r, network, outages);
      const day = assess(net, outages, changes).coverDays;
      if (day === null) continue;
      const until = (end: number) =>
        assess(
          net,
          outages.map((o) => ({ ...o, days: Math.min(o.days, end + (changes.recoverSooner?.[o.site] ?? 0)) })),
          changes
        ).lostProfitUsd;
      const tolerance = 1e-5 * net.weeklyProfitUsd;
      if (day > 0.01) expect(until(day - 0.005), `seed ${seed}`).toBeLessThan(tolerance);
      expect(until(day + 0.5), `seed ${seed}`).toBeGreaterThan(0);
    }
  });

  it('never gains from a longer outage, and each extra day costs at least as much', () => {
    const net = indexNetwork(sampleNetwork());
    for (const site of net.network.sites) {
      let before = 0;
      let step = 0;
      for (let days = 5; days <= 150; days += 5) {
        const loss = assess(net, [{ site: site.code, days }]).lostProfitUsd;
        expect(loss - before).toBeGreaterThanOrEqual(step - 1);
        step = loss - before;
        before = loss;
      }
    }
  });

  it('prices one more day of stock the same as adding it', () => {
    const net = indexNetwork(sampleNetwork());
    for (const site of net.network.sites) {
      const outages = [{ site: site.code, days: site.recoverDays * 1.5 }];
      const base = assess(net, outages);
      for (const { item, usdPerDay } of base.stockValue.slice(0, 4)) {
        const step = 0.01;
        const more = assess(net, outages, { extraStockDays: { [item]: step } });
        const saved = (base.lostProfitUsd - more.lostProfitUsd) / step;
        expect(saved, `${site.code} ${item}`).toBeLessThanOrEqual(usdPerDay * 1.001 + 1);
        expect(saved, `${site.code} ${item}`).toBeGreaterThan(usdPerDay * 0.5);
      }
    }
  });
});

/**
 * The same question written a second way, for an independent solver.
 *
 * This follows the paper's own form instead of the engine's: real units, an
 * explicit flow from every maker to every user, and stock carried from one
 * period to the next. Nothing is shared with the engine but the inputs.
 */
function inOriginalUnits(
  network: Network,
  outages: Outage[],
  changes: Changes,
  actFromDay = 0
): PlainProgram | null {
  const down = new Map<string, number>();
  for (const o of outages) {
    const days = o.days - (changes.recoverSooner?.[o.site] ?? 0);
    if (days > 0) down.set(o.site, Math.max(down.get(o.site) ?? 0, days));
  }
  if (down.size === 0) return null;
  const horizon = Math.max(...down.values());
  const cuts = new Set(down.values());
  for (const b of changes.backups ?? []) {
    if (b.fromDay > 0 && b.fromDay < horizon) cuts.add(b.fromDay);
  }
  if (actFromDay > 0) cuts.add(actFromDay);
  const ends = [...cuts].sort((a, b) => a - b);

  const demand = new Map<string, number>();
  const visit = (code: string, units: number) => {
    demand.set(code, (demand.get(code) ?? 0) + units);
    for (const line of network.bom) {
      if (line.parent === code) visit(line.child, units * line.quantity);
    }
  };
  for (const i of network.items) if (i.kind === 'product') visit(i.code, i.weeklyDemand);

  const isProduct = (code: string) =>
    network.items.some((i) => i.code === code && i.kind === 'product');
  const makers = network.siteItems.map((link, n) => ({
    id: `m${n}`,
    item: link.item,
    site: link.site as string | null,
    perWeek: link.weeklyMax,
    from: down.get(link.site) ?? 0,
  }));
  (changes.backups ?? []).forEach((b, n) => {
    if (b.fromDay < horizon) {
      makers.push({
        id: `b${n}`,
        item: b.item,
        site: null,
        perWeek: b.share * demand.get(b.item)!,
        from: b.fromDay,
      });
    }
  });

  const objective = new Map<string, number>();
  const rows: PlainProgram['rows'] = [];
  const itemId = new Map(network.items.map((i, n) => [i.code, `i${n}`]));
  ends.forEach((end, p) => {
    const weeks = (end - (ends[p - 1] ?? 0)) / 7;
    const start = ends[p - 1] ?? 0;
    for (const m of makers) {
      const made = `u_${m.id}_${p}`;
      const limit = start >= m.from ? m.perWeek * weeks : 0;
      rows.push({ terms: new Map([[made, 1]]), op: '<=', rhs: limit });
      // Everything a maker builds must be covered by parts that reach it.
      for (const line of network.bom.filter((l) => l.parent === m.item)) {
        const terms = new Map([[made, line.quantity]]);
        for (const s of makers.filter((x) => x.item === line.child)) {
          terms.set(`y_${s.id}_${m.id}_${p}`, -1);
        }
        terms.set(`z_${itemId.get(line.child)}_${m.id}_${p}`, -1);
        rows.push({ terms, op: '<=', rhs: 0 });
      }
    }
    for (const s of network.sites) {
      if (!s.weeklyLimit) continue;
      const terms = new Map(
        makers
          .filter((m) => m.site === s.code && isProduct(m.item))
          .map((m) => [`u_${m.id}_${p}`, 1])
      );
      if (terms.size) rows.push({ terms, op: '<=', rhs: s.weeklyLimit * weeks });
    }
    for (const item of network.items) {
      const id = itemId.get(item.code)!;
      const users = makers.filter((m) =>
        network.bom.some((l) => l.parent === m.item && l.child === item.code)
      );
      // Output is shipped to a user or put into stock.
      const intoStock: [string, number][] = [];
      for (const m of makers.filter((x) => x.item === item.code)) {
        const terms = new Map([[`u_${m.id}_${p}`, -1], [`k_${m.id}_${p}`, 1]]);
        for (const u of users) terms.set(`y_${m.id}_${u.id}_${p}`, 1);
        rows.push({ terms, op: '<=', rhs: 0 });
        intoStock.push([`k_${m.id}_${p}`, -1]);
      }
      const outOfStock: [string, number][] = users.map((u) => [`z_${id}_${u.id}_${p}`, 1]);
      if (item.kind === 'product') outOfStock.push([`s_${id}_${p}`, 1]);
      const days = item.stockDays + (changes.extraStockDays?.[item.code] ?? 0);
      const terms = new Map([[`v_${id}_${p}`, 1], ...intoStock, ...outOfStock]);
      if (p > 0) terms.set(`v_${id}_${p - 1}`, -1);
      rows.push({
        terms,
        op: '=',
        rhs: p === 0 ? (days / 7) * demand.get(item.code)! : 0,
      });
      if (item.kind === 'product') {
        rows.push({
          terms: new Map([[`s_${id}_${p}`, 1], [`l_${id}_${p}`, 1]]),
          op: '=',
          rhs: item.weeklyDemand * weeks,
        });
        objective.set(`l_${id}_${p}`, item.unitProfitUsd);
        if (end <= actFromDay) {
          rows.push({ terms: new Map([[`l_${id}_${p}`, 1]]), op: '=', rhs: 0 });
        }
      }
    }
  });
  return { sense: 'min', objective, rows };
}

function randomNetwork(r: Random): Network {
  const layers = r.whole(1, 3);
  const items: Network['items'] = [];
  const bom: Network['bom'] = [];
  const byLayer: string[][] = [];
  const nProducts = r.whole(1, 4);
  byLayer.push(
    Array.from({ length: nProducts }, (_, i) => {
      items.push({
        code: `P${i}`, name: `P${i}`, kind: 'product', stockDays: stock(r),
        unitCostUsd: 1, weeklyDemand: r.whole(20, 900), unitProfitUsd: r.whole(5, 900),
      });
      return `P${i}`;
    })
  );
  for (let layer = 1; layer <= layers; layer++) {
    const above = byLayer.flat();
    byLayer.push(
      Array.from({ length: r.whole(1, 4) }, (_, i) => {
        const code = `L${layer}-${i}`;
        items.push({
          code, name: code, kind: 'part', stockDays: stock(r), unitCostUsd: 1,
          weeklyDemand: 0, unitProfitUsd: 0,
        });
        const parents = new Set([r.pick(byLayer[layer - 1])]);
        if (r.chance(0.5)) parents.add(r.pick(above));
        for (const parent of parents) {
          bom.push({ parent, child: code, quantity: r.pick([1, 1, 2, 4, 40]) });
        }
        return code;
      })
    );
  }
  const use = new Map<string, number>();
  const visit = (code: string, units: number) => {
    use.set(code, (use.get(code) ?? 0) + units);
    for (const l of bom) if (l.parent === code) visit(l.child, units * l.quantity);
  };
  for (const i of items) if (i.kind === 'product') visit(i.code, i.weeklyDemand);

  const siteCount = r.whole(2, 8);
  const sites: Network['sites'] = Array.from({ length: siteCount }, (_, i) => ({
    code: `S${i}`, name: `S${i}`, place: '', country: '', lat: 0, lon: 0,
    kind: 'supplier', recoverDays: 30, weeklyLimit: null,
  }));
  const siteItems: Network['siteItems'] = [];
  for (const i of items) {
    const chosen = new Set(
      Array.from({ length: r.pick([1, 1, 2, 3]) }, () => r.pick(sites).code)
    );
    for (const site of chosen) {
      siteItems.push({
        site, item: i.code, share: 1 / chosen.size,
        weeklyMax: Math.round(use.get(i.code)! * r.between(0.4, 1.4)),
      });
    }
  }
  if (r.chance(0.5)) {
    // The limit covers finished products only. The plant may make parts as well.
    const products = siteItems.filter((l) => l.item.startsWith('P'));
    const { site } = r.pick(products);
    const plant = sites.find((s) => s.code === site)!;
    const made = products.filter((l) => l.site === site);
    plant.kind = 'plant';
    plant.weeklyLimit = Math.max(
      1,
      Math.round(made.reduce((s, l) => s + l.weeklyMax, 0) * r.between(0.4, 1.1))
    );
  }
  return { sites, items, bom, siteItems };
}

/**
 * Adds one part that every product needs and one site makes.
 *
 * Waiting only costs money when products compete for the same scarce part, which
 * a purely random network almost never produces.
 */
function withSharedPart(r: Random, network: Network) {
  const maker = 'SHARED';
  const products = network.items.filter((i) => i.kind === 'product');
  while (products.length < 2) {
    const copy = { ...products[0], code: 'EXTRA', unitProfitUsd: r.whole(5, 900) };
    products.push(copy);
    network.items.push(copy);
    network.siteItems.push({
      site: network.sites[0].code, item: copy.code, share: 1,
      weeklyMax: Math.round(copy.weeklyDemand * 1.3),
    });
  }
  let use = 0;
  for (const product of products) {
    const quantity = r.pick([1, 1, 2, 3]);
    network.bom.push({ parent: product.code, child: 'SCARCE', quantity });
    use += quantity * product.weeklyDemand;
  }
  network.items.push({
    code: 'SCARCE', name: 'Scarce', kind: 'part', stockDays: r.whole(8, 60),
    unitCostUsd: 1, weeklyDemand: 0, unitProfitUsd: 0,
  });
  network.sites.push({ ...network.sites[0], code: maker, kind: 'supplier', weeklyLimit: null });
  network.siteItems.push({ site: maker, item: 'SCARCE', share: 1, weeklyMax: use });
  return { network, maker };
}

const stock = (r: Random) => (r.chance(0.3) ? 0 : r.whole(1, 40));

function randomOutages(r: Random, network: Network): Outage[] {
  const chosen = new Set(
    Array.from({ length: r.whole(1, 3) }, () => r.pick(network.sites).code)
  );
  return [...chosen].map((site) => ({ site, days: r.whole(1, 120) }));
}

function randomChanges(r: Random, network: Network, outages: Outage[]): Changes {
  if (r.chance(0.4)) return {};
  const item = () => r.pick(network.items).code;
  return {
    extraStockDays: r.chance(0.5) ? { [item()]: r.whole(1, 20) } : undefined,
    recoverSooner: r.chance(0.5) ? { [r.pick(outages).site]: r.whole(1, 30) } : undefined,
    backups: r.chance(0.5)
      ? Array.from({ length: r.whole(1, 2) }, () => ({
          item: item(), share: r.between(0.1, 1), fromDay: r.whole(0, 60),
        }))
      : undefined,
  };
}

function tiny(options: { chipStockDays: number; secondMaker?: number }): Network {
  const site = (code: string) => ({
    code, name: code, place: '', country: '', lat: 0, lon: 0,
    kind: 'supplier' as const, recoverDays: 30, weeklyLimit: null,
  });
  return {
    sites: [site('CHIPS'), site('ASSEMBLY'), site('OTHER')],
    items: [
      { code: 'BIKE', name: 'Bike', kind: 'product', stockDays: 0, unitCostUsd: 1, weeklyDemand: 7, unitProfitUsd: 100 },
      { code: 'CHIP', name: 'Chip', kind: 'part', stockDays: options.chipStockDays, unitCostUsd: 1, weeklyDemand: 0, unitProfitUsd: 0 },
    ],
    bom: [{ parent: 'BIKE', child: 'CHIP', quantity: 1 }],
    siteItems: [
      { site: 'CHIPS', item: 'CHIP', share: 1, weeklyMax: 7 },
      { site: 'ASSEMBLY', item: 'BIKE', share: 1, weeklyMax: 7 },
      ...(options.secondMaker
        ? [{ site: 'OTHER', item: 'CHIP', share: 0, weeklyMax: 7 * options.secondMaker }]
        : []),
    ],
  };
}

function twoBikes(): Network {
  const base = tiny({ chipStockDays: 10 });
  return {
    ...base,
    items: [
      { ...base.items[0], code: 'CHEAP', unitProfitUsd: 100 },
      { ...base.items[0], code: 'DEAR', unitProfitUsd: 300 },
      base.items[1],
    ],
    bom: ['CHEAP', 'DEAR'].map((parent) => ({ parent, child: 'CHIP', quantity: 1 })),
    siteItems: [
      { site: 'CHIPS', item: 'CHIP', share: 1, weeklyMax: 14 },
      { site: 'ASSEMBLY', item: 'CHEAP', share: 1, weeklyMax: 7 },
      { site: 'ASSEMBLY', item: 'DEAR', share: 1, weeklyMax: 7 },
    ],
  };
}

function twoParts(): Network {
  const base = tiny({ chipStockDays: 0 });
  const site = (code: string) => ({ ...base.sites[0], code });
  return {
    sites: [site('SITE-A'), site('SITE-B'), site('ASSEMBLY')],
    items: [
      base.items[0],
      { ...base.items[1], code: 'A' },
      { ...base.items[1], code: 'B' },
    ],
    bom: [
      { parent: 'BIKE', child: 'A', quantity: 1 },
      { parent: 'BIKE', child: 'B', quantity: 1 },
    ],
    siteItems: [
      { site: 'SITE-A', item: 'A', share: 1, weeklyMax: 7 },
      { site: 'SITE-B', item: 'B', share: 1, weeklyMax: 7 },
      { site: 'ASSEMBLY', item: 'BIKE', share: 1, weeklyMax: 7 },
    ],
  };
}
