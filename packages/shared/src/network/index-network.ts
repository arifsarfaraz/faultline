import type { BomLine, Item, Network, Site, SiteItem } from './types.js';

/** A network with its lookups and normal weekly use worked out once. */
export interface IndexedNetwork {
  network: Network;
  site: ReadonlyMap<string, Site>;
  item: ReadonlyMap<string, Item>;
  /** Items ordered so that every item comes after everything that uses it. */
  order: readonly Item[];
  /** Units used in a normal week. */
  weeklyUse: ReadonlyMap<string, number>;
  /** Lines where the item is the child: who uses it. */
  usedBy: ReadonlyMap<string, readonly BomLine[]>;
  /** Lines where the item is the parent: what it needs. */
  needs: ReadonlyMap<string, readonly BomLine[]>;
  makers: ReadonlyMap<string, readonly SiteItem[]>;
  makes: ReadonlyMap<string, readonly SiteItem[]>;
  products: readonly Item[];
  weeklyProfitUsd: number;
}

export class NetworkError extends Error {
  override name = 'NetworkError';
  constructor(readonly problems: readonly string[]) {
    super(problems.slice(0, 3).join(' '));
  }
}

export function indexNetwork(network: Network): IndexedNetwork {
  const problems = structuralProblems(network);
  if (problems.length > 0) throw new NetworkError(problems);

  const site = new Map(network.sites.map((s) => [s.code, s]));
  const item = new Map(network.items.map((i) => [i.code, i]));
  const usedBy = group(network.bom, (line) => line.child);
  const needs = group(network.bom, (line) => line.parent);
  const makers = group(network.siteItems, (link) => link.item);
  const makes = group(network.siteItems, (link) => link.site);

  const order = usersFirst(network.items, usedBy, needs);
  if (order.length < network.items.length) {
    const placed = new Set(order);
    const stuck = network.items.filter((i) => !placed.has(i)).map((i) => i.code);
    throw new NetworkError([
      `These items need each other in a loop: ${stuck.join(', ')}.`,
    ]);
  }

  const weeklyUse = new Map<string, number>();
  for (const it of order) {
    let use = it.kind === 'product' ? it.weeklyDemand : 0;
    for (const line of usedBy.get(it.code) ?? []) {
      use += line.quantity * (weeklyUse.get(line.parent) ?? 0);
    }
    weeklyUse.set(it.code, use);
  }
  const products = network.items.filter((i) => i.kind === 'product');
  return {
    network,
    site,
    item,
    order,
    weeklyUse,
    usedBy,
    needs,
    makers,
    makes,
    products,
    weeklyProfitUsd: products.reduce(
      (sum, p) => sum + p.weeklyDemand * p.unitProfitUsd,
      0
    ),
  };
}

/** Yearly spend with a site at its usual share. */
export function yearlySpendUsd(net: IndexedNetwork, site: string): number {
  let spend = 0;
  for (const link of net.makes.get(site) ?? []) {
    const item = net.item.get(link.item)!;
    if (item.kind === 'product') continue;
    spend += link.share * net.weeklyUse.get(item.code)! * item.unitCostUsd * 52;
  }
  return spend;
}

function structuralProblems(network: Network): string[] {
  const problems: string[] = [];
  const sites = new Set<string>();
  const items = new Set<string>();
  const check = (ok: boolean, problem: string) => {
    if (!ok) problems.push(problem);
  };
  for (const s of network.sites) {
    check(!sites.has(s.code), `Site ${s.code} is listed twice.`);
    sites.add(s.code);
    check(
      Math.abs(s.lat) <= 90 && Math.abs(s.lon) <= 180,
      `Site ${s.code} has a position that is not on the map.`
    );
    check(s.recoverDays > 0, `Site ${s.code} needs days to recover above zero.`);
  }
  for (const i of network.items) {
    check(!items.has(i.code), `Item ${i.code} is listed twice.`);
    items.add(i.code);
    check(i.stockDays >= 0, `Item ${i.code} has negative stock.`);
    if (i.kind === 'product') {
      check(i.weeklyDemand > 0, `Product ${i.code} needs weekly demand.`);
      check(i.unitProfitUsd > 0, `Product ${i.code} needs a profit per unit.`);
    }
  }
  for (const line of network.bom) {
    check(items.has(line.parent), `Unknown parent item ${line.parent}.`);
    check(items.has(line.child), `Unknown child item ${line.child}.`);
    check(
      line.quantity > 0,
      `${line.parent} needs a quantity of ${line.child} above zero.`
    );
  }
  for (const link of network.siteItems) {
    check(sites.has(link.site), `Unknown site ${link.site}.`);
    check(items.has(link.item), `Unknown item ${link.item}.`);
    check(link.weeklyMax >= 0, `${link.site} has negative output.`);
  }
  if (problems.length > 0) return problems;

  const made = new Set(network.siteItems.map((link) => link.item));
  const used = new Set(network.bom.map((line) => line.child));
  for (const i of network.items) {
    check(made.has(i.code), `Nothing makes ${i.name}.`);
    check(
      i.kind === 'product' || used.has(i.code),
      `Nothing uses ${i.name}. Remove it or add it to a product.`
    );
  }
  check(
    network.items.some((i) => i.kind === 'product'),
    'The network has no product.'
  );
  return problems;
}

/** Topological order from products down to raw parts. */
function usersFirst(
  items: readonly Item[],
  usedBy: ReadonlyMap<string, readonly BomLine[]>,
  needs: ReadonlyMap<string, readonly BomLine[]>
): Item[] {
  const byCode = new Map(items.map((i) => [i.code, i]));
  const waiting = new Map(
    items.map((i) => [i.code, usedBy.get(i.code)?.length ?? 0])
  );
  const ready = items.filter((i) => waiting.get(i.code) === 0);
  const order: Item[] = [];
  while (ready.length > 0) {
    const next = ready.shift()!;
    order.push(next);
    for (const line of needs.get(next.code) ?? []) {
      const left = waiting.get(line.child)! - 1;
      waiting.set(line.child, left);
      if (left === 0) ready.push(byCode.get(line.child)!);
    }
  }
  return order;
}

function group<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = groups.get(k);
    if (list) list.push(row);
    else groups.set(k, [row]);
  }
  return groups;
}
