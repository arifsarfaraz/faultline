import type { IndexedNetwork } from '../network/index-network.js';
import type { Item } from '../network/types.js';
import {
  assess,
  daysUntilLoss,
  lostProfit,
  type Assessment,
  type Changes,
  type Outage,
} from './disruption.js';

/** Yearly cost of holding stock, as a share of its value. An assumption. */
export const HOLDING_RATE = 0.2;
/** Size of each option compared in `whatHelps`. */
export const OPTION = {
  stockDays: 7,
  recoverDays: 7,
  backupShare: 0.5,
  backupFromDay: 14,
} as const;

export interface SupplyFact {
  item: Item;
  /** The site's usual share of supply, 0 to 1. */
  share: number;
  /** What every other site together can make, as a share of normal use. */
  others: number;
  stockDays: number;
}

/** How much the network leans on a site, item by item. */
export function supplyFacts(net: IndexedNetwork, site: string): SupplyFact[] {
  return (net.makes.get(site) ?? [])
    .map((link) => {
      const item = net.item.get(link.item)!;
      const use = net.weeklyUse.get(item.code)!;
      const others = (net.makers.get(item.code) ?? [])
        .filter((other) => other.site !== site)
        .reduce((sum, other) => sum + other.weeklyMax, 0);
      return {
        item,
        share: link.share,
        others: use > 0 ? others / use : 0,
        stockDays: item.stockDays,
      };
    })
    .sort((a, b) => b.share - a.share || a.others - b.others);
}

export interface Trace {
  /** Item codes in columns: what the site makes first, products last. */
  layers: string[][];
  links: { from: string; to: string }[];
}

/** Everything downstream of a site, ready to draw from left to right. */
export function traceFrom(net: IndexedNetwork, sites: readonly string[]): Trace {
  const start = new Set(
    sites.flatMap((s) => (net.makes.get(s) ?? []).map((link) => link.item))
  );
  const reached = new Set(start);
  const links: Trace['links'] = [];
  const queue = [...start];
  while (queue.length > 0) {
    const code = queue.shift()!;
    for (const line of net.usedBy.get(code) ?? []) {
      links.push({ from: code, to: line.parent });
      if (!reached.has(line.parent)) {
        reached.add(line.parent);
        queue.push(line.parent);
      }
    }
  }
  // Column = longest path to a product, so arrows always point right.
  const height = new Map<string, number>();
  for (const item of net.order) {
    if (!reached.has(item.code)) continue;
    const above = (net.usedBy.get(item.code) ?? []).map(
      (line) => (height.get(line.parent) ?? 0) + 1
    );
    height.set(item.code, Math.max(0, ...above));
  }
  const tallest = Math.max(0, ...height.values());
  const layers: string[][] = Array.from({ length: tallest + 1 }, () => []);
  for (const item of net.order) {
    const h = height.get(item.code);
    if (h !== undefined) layers[tallest - h].push(item.code);
  }
  untangle(layers, links);
  return { layers, links };
}

/**
 * Reorders the columns so that fewer lines cross.
 *
 * Each pass moves items towards the middle of what they connect to, once from
 * the left and once from the right. A pass can make things worse, so the best
 * order seen is the one kept.
 */
function untangle(layers: string[][], links: Trace['links']): void {
  let best = layers.map((layer) => [...layer]);
  let fewest = crossings(layers, links);
  for (let pass = 0; pass < 8 && fewest > 0; pass++) {
    const isForward = pass % 2 === 0;
    const at = heights(layers);
    const columns = isForward ? layers : [...layers].reverse();
    for (const layer of columns) {
      const pull = new Map(
        layer.map((code) => {
          const ends = links.flatMap((l) =>
            isForward
              ? l.to === code ? [at.get(l.from)!] : []
              : l.from === code ? [at.get(l.to)!] : []
          );
          const total = ends.reduce((sum, y) => sum + y, 0);
          return [code, ends.length > 0 ? total / ends.length : at.get(code)!];
        })
      );
      layer.sort((a, b) => pull.get(a)! - pull.get(b)!);
      layer.forEach((code, i) => at.set(code, i + 0.5 - layer.length / 2));
    }
    const count = crossings(layers, links);
    if (count < fewest) {
      fewest = count;
      best = layers.map((layer) => [...layer]);
    }
  }
  best.forEach((layer, i) => (layers[i] = layer));
}

/** How far each item is above or below the middle of its column, in rows. */
function heights(layers: readonly string[][]): Map<string, number> {
  return new Map(
    layers.flatMap((layer) =>
      layer.map((code, i) => [code, i + 0.5 - layer.length / 2] as const)
    )
  );
}

function crossings(layers: readonly string[][], links: Trace['links']): number {
  const y = heights(layers);
  const x = new Map(layers.flatMap((layer, i) => layer.map((c) => [c, i] as const)));
  const lines = links.map(({ from, to }) => {
    const [x1, y1, x2] = [x.get(from)!, y.get(from)!, x.get(to)!];
    const slope = (y.get(to)! - y1) / (x2 - x1);
    return { x1, x2, at: (column: number) => y1 + slope * (column - x1) };
  });
  let count = 0;
  lines.forEach((a, i) => {
    for (const b of lines.slice(i + 1)) {
      const start = Math.max(a.x1, b.x1);
      const end = Math.min(a.x2, b.x2);
      if (start < end && (a.at(start) - b.at(start)) * (a.at(end) - b.at(end)) < -1e-9) {
        count++;
      }
    }
  });
  return count;
}

export interface LossCurve {
  points: { days: number; lossUsd: number }[];
  /** Days until the first lost sale, or null if this site alone never causes one. */
  coverDays: number | null;
}

/** Lost profit against length of outage for one site. */
export function lossCurve(
  net: IndexedNetwork,
  site: string,
  maxDays: number,
  changes: Changes = {},
  steps = 24
): LossCurve {
  const coverDays = daysUntilLoss(net, [{ site, days: Infinity }], changes);
  const days = new Set([0, maxDays]);
  if (coverDays !== null && coverDays < maxDays) days.add(coverDays);
  for (let i = 1; i < steps; i++) days.add((maxDays * i) / steps);
  return {
    coverDays,
    points: [...days]
      .sort((a, b) => a - b)
      .map((d) => ({
        days: d,
        lossUsd: lostProfit(net, [{ site, days: d }], changes),
      })),
  };
}

export interface Option {
  kind: 'stock' | 'backup' | 'recovery';
  /** An item code, or a site code for `recovery`. */
  target: string;
  changes: Changes;
  savedUsd: number;
  /** What it costs to hold the extra stock. Null for the others. */
  yearlyCostUsd: number | null;
}

/** Two sets of changes at once. Stock and days saved add up. */
export function combine(a: Changes, b: Changes): Changes {
  return {
    extraStockDays: sum(a.extraStockDays, b.extraStockDays),
    recoverSooner: sum(a.recoverSooner, b.recoverSooner),
    backups: [...(a.backups ?? []), ...(b.backups ?? [])],
  };
}

function sum(
  a: Readonly<Record<string, number>> = {},
  b: Readonly<Record<string, number>> = {}
): Record<string, number> {
  const total = { ...a };
  for (const [key, value] of Object.entries(b)) {
    total[key] = (total[key] ?? 0) + value;
  }
  return total;
}

interface HelpOptions {
  /** Changes already made. Each option is tried on top of them. */
  changes?: Changes;
  /** The result with those changes, when it is known. */
  base?: Assessment;
  limit?: number;
}

/**
 * Tries one more change at a time and ranks what each would save.
 *
 * The model's own prices say which stock is worth trying, so only a handful of
 * the possible changes has to be solved.
 */
export function whatHelps(
  net: IndexedNetwork,
  outages: readonly Outage[],
  { changes = {}, base = assess(net, outages, changes), limit = 5 }: HelpOptions = {}
): Option[] {
  if (base.lostProfitUsd <= 0) return [];
  const down = outages.filter((o) => o.days > 0);
  const tries: Omit<Option, 'savedUsd'>[] = [];

  for (const { item } of base.stockValue.slice(0, 5)) {
    tries.push({
      kind: 'stock',
      target: item,
      changes: { extraStockDays: { [item]: OPTION.stockDays } },
      yearlyCostUsd: holdingCostUsd(net, item, OPTION.stockDays),
    });
  }
  const valued = new Set(base.stockValue.map((v) => v.item));
  const made = new Set(
    down.flatMap((o) => (net.makes.get(o.site) ?? []).map((link) => link.item))
  );
  const backedUp = new Set((changes.backups ?? []).map((b) => b.item));
  for (const item of made) {
    if (!valued.has(item) || backedUp.has(item)) continue;
    tries.push({
      kind: 'backup',
      target: item,
      changes: {
        backups: [
          { item, share: OPTION.backupShare, fromDay: OPTION.backupFromDay },
        ],
      },
      yearlyCostUsd: null,
    });
  }
  for (const site of new Set(down.map((o) => o.site))) {
    tries.push({
      kind: 'recovery',
      target: site,
      changes: { recoverSooner: { [site]: OPTION.recoverDays } },
      yearlyCostUsd: null,
    });
  }
  return tries
    .map((option) => ({
      ...option,
      savedUsd:
        base.lostProfitUsd -
        lostProfit(net, outages, combine(changes, option.changes)),
    }))
    .filter((option) => option.savedUsd > base.lostProfitUsd * 0.001)
    .sort(byWorth)
    .slice(0, limit);
}

/** The largest saving first. For the same saving, the cheaper to hold. */
function byWorth(a: Option, b: Option): number {
  const cost = (option: Option) => option.yearlyCostUsd ?? Infinity;
  const [saving, other] = [Math.round(a.savedUsd), Math.round(b.savedUsd)];
  if (saving !== other) return other - saving;
  return cost(a) === cost(b) ? 0 : cost(a) - cost(b);
}

/** Yearly cost of holding `days` more of an item. */
export function holdingCostUsd(
  net: IndexedNetwork,
  item: string,
  days: number
): number {
  const perDay = net.weeklyUse.get(item)! / 7;
  return perDay * days * net.item.get(item)!.unitCostUsd * HOLDING_RATE;
}
