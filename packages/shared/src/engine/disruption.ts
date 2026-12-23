import type { IndexedNetwork } from '../network/index-network.js';
import { solve, type LinearRow } from './simplex.js';

/** A site makes nothing for this many days, then returns to full output. */
export interface Outage {
  site: string;
  days: number;
}

/** An extra maker of an item that starts after a delay. */
export interface Backup {
  item: string;
  /** Output as a share of the item's normal weekly use, 0 to 1. */
  share: number;
  fromDay: number;
}

/** What someone could do about it. */
export interface Changes {
  /** Extra days of normal use in stock, by item. */
  extraStockDays?: Readonly<Record<string, number>>;
  /** Days taken off a site's recovery, by site. */
  recoverSooner?: Readonly<Record<string, number>>;
  backups?: readonly Backup[];
}

export interface ProductLoss {
  item: string;
  plannedUnits: number;
  lostUnits: number;
  lostProfitUsd: number;
}

export interface Assessment {
  /** Days until the last site is back. */
  days: number;
  plannedProfitUsd: number;
  lostProfitUsd: number;
  products: ProductLoss[];
  /** Profit saved by one more day of stock, by item, largest first. */
  stockValue: { item: string; usdPerDay: number }[];
  /** Days every sale can still be met, or null if no sale is lost at all. */
  coverDays: number | null;
}

export interface LossOptions {
  /**
   * Nobody acts until this day: every order is filled as usual until then, and
   * only the time after it can be planned. Must not be later than `coverDays`.
   */
  actFromDay?: number;
}

/** Losses under this are arithmetic noise. */
const CENT = 0.01;

/**
 * The smallest profit loss possible for a set of outages, and what lies behind it.
 *
 * Follows the time-to-recover model of Simchi-Levi et al. (2015), extended to
 * sites that come back at different times: the horizon is cut at each return,
 * and parts can be used only after they are made. Goods in transit are left out.
 */
export function assess(
  net: IndexedNetwork,
  outages: readonly Outage[],
  changes: Changes = {}
): Assessment {
  const best = bestPlan(net, outages, changes);
  if (!best) {
    return {
      days: 0,
      plannedProfitUsd: 0,
      lostProfitUsd: 0,
      products: net.products.map((p) => ({
        item: p.code,
        plannedUnits: 0,
        lostUnits: 0,
        lostProfitUsd: 0,
      })),
      stockValue: [],
      coverDays: null,
    };
  }
  const { days, products, lostProfitUsd, stockPrices } = best;
  const isLoss = lostProfitUsd > 0;
  return {
    days,
    plannedProfitUsd: (days / 7) * net.weeklyProfitUsd,
    lostProfitUsd,
    products,
    stockValue: isLoss
      ? stockPrices
          .map(([item, price]) => ({
            item,
            usdPerDay: (price * net.weeklyProfitUsd) / 7,
          }))
          .filter((entry) => entry.usdPerDay > 1)
          .sort((a, b) => b.usdPerDay - a.usdPerDay)
      : [],
    coverDays: isLoss ? daysUntilLoss(net, outages, changes) : null,
  };
}

/**
 * The loss alone, for comparing many cases.
 *
 * `assess` solves the model again for every return to find the days covered.
 */
export function lostProfit(
  net: IndexedNetwork,
  outages: readonly Outage[],
  changes: Changes = {},
  options: LossOptions = {}
): number {
  return bestPlan(net, outages, changes, options)?.lostProfitUsd ?? 0;
}

/** Solves the model once, or not at all if nothing is down. */
function bestPlan(
  net: IndexedNetwork,
  outages: readonly Outage[],
  changes: Changes,
  options: LossOptions = {}
) {
  const plan = planFor(net, outages, changes);
  const days = plan.ends.at(-1) ?? 0;
  if (days === 0) return null;
  const actFrom = Math.min(options.actFromDay ?? 0, days);
  if (actFrom > 0 && !plan.ends.includes(actFrom)) {
    plan.ends.push(actFrom);
    plan.ends.sort((a, b) => a - b);
  }

  const lengths = plan.ends.map((end, p) => (end - (plan.ends[p - 1] ?? 0)) / 7);
  const model = new ModelBuilder(plan);
  const output = model.addOutput(lengths.length);

  // Sales are variables, worth their share of the network's weekly profit.
  const sales = net.products.map((product) => {
    const worth =
      (product.weeklyDemand * product.unitProfitUsd) / net.weeklyProfitUsd;
    return lengths.map(() => model.addVariable(worth));
  });
  model.limitOutput(output, lengths);
  net.products.forEach((product, f) => {
    lengths.forEach((length, p) => {
      model.addRow([[sales[f][p], 1]], length);
      if (plan.ends[p] <= actFrom) model.addRow([[sales[f][p], -1]], -length);
      model.balance(product.code, p, output, (q) => [[sales[f][q], 1]], 0);
    });
  });
  model.balanceParts(output, lengths.length);

  const solution = model.solve();
  if (solution.status === 'infeasible' && actFrom > 0) {
    throw new RangeError('Stock does not last until the day chosen to act.');
  }
  if (solution.status !== 'optimal') {
    throw new Error(`The disruption model came back ${solution.status}.`);
  }

  const horizonWeeks = days / 7;
  let total = 0;
  const products: ProductLoss[] = net.products.map((product, f) => {
    const soldWeeks = sales[f].reduce((sum, v) => sum + solution.x[v], 0);
    const lostUnits =
      Math.max(0, horizonWeeks - soldWeeks) * product.weeklyDemand;
    const lost = lostUnits * product.unitProfitUsd;
    total += lost;
    return {
      item: product.code,
      plannedUnits: horizonWeeks * product.weeklyDemand,
      lostUnits,
      lostProfitUsd: lost,
    };
  });
  return {
    days,
    products,
    lostProfitUsd: total > CENT ? total : 0,
    /** Gain from one more week of stock, by item. */
    stockPrices: [...model.stockRows].map(
      ([item, rows]) =>
        [item, rows.reduce((sum, row) => sum + solution.prices[row], 0)] as const
    ),
  };
}

/**
 * Days the network can meet all demand, or null if it never falls short.
 *
 * With one site out for good this is its time to survive.
 */
export function daysUntilLoss(
  net: IndexedNetwork,
  outages: readonly Outage[],
  changes: Changes = {}
): number | null {
  const plan = planFor(net, outages, changes);
  for (let stage = 0; stage < plan.ends.length; stage++) {
    const start = plan.ends[stage - 1] ?? 0;
    const full = (plan.ends[stage] - start) / 7;
    const reached = longestCoverWeeks(plan, stage);
    if (reached < full - 1e-7) return start + reached * 7;
  }
  return null;
}

/**
 * How long stage `stage` can run with every sale met, given that all earlier
 * stages ran in full. Infinity if it can run forever.
 */
function longestCoverWeeks(plan: Plan, stage: number): number {
  const { net } = plan;
  const done = plan.ends
    .slice(0, stage)
    .map((end, p) => (end - (plan.ends[p - 1] ?? 0)) / 7);
  const model = new ModelBuilder(plan);
  const output = model.addOutput(stage + 1);
  const length = model.addVariable(1);
  model.limitOutput(output, done, length);
  for (const product of net.products) {
    let demanded = 0;
    for (let p = 0; p <= stage; p++) {
      if (p < stage) demanded += done[p];
      const isLast = p === stage;
      model.balance(
        product.code,
        p,
        output,
        (q) => (isLast && q === stage ? [[length, 1]] : []),
        demanded
      );
    }
  }
  model.balanceParts(output, stage + 1);
  const solution = model.solve();
  if (solution.status === 'unbounded') return Infinity;
  return solution.status === 'optimal' ? solution.value : 0;
}

/** What it costs to wait, and how long there is to decide. */
export interface Window {
  coverDays: number;
  /** Loss if someone acts at once: the smallest loss possible. */
  actNowUsd: number;
  /** Loss if every order is filled as usual until stock runs out. */
  waitUsd: number;
  /** Last day to act before waiting starts to cost money. */
  decideByDay: number;
}

/**
 * How the loss grows if nobody acts, or null if no sale is lost.
 *
 * The smallest loss usually means holding scarce parts for the products that
 * earn most from them, and that has to begin while every shelf still looks full.
 */
export function actionWindow(
  net: IndexedNetwork,
  outages: readonly Outage[],
  base: Assessment = assess(net, outages),
  changes: Changes = {}
): Window | null {
  if (base.coverDays === null) return null;
  const latest = Math.max(0, base.coverDays - 1e-4);
  const lossFrom = (day: number) =>
    day <= 0
      ? base.lostProfitUsd
      : lostProfit(net, outages, changes, { actFromDay: day });
  const waitUsd = Math.max(base.lostProfitUsd, lossFrom(latest));
  // Under half a percent is not worth calling a deadline.
  const allowed = base.lostProfitUsd + 0.005 * waitUsd;
  let low = 0;
  let high = latest;
  if (waitUsd <= allowed) low = latest;
  // The loss is a convex function of the day, so halving finds the point.
  while (high - low > 0.05) {
    const middle = (low + high) / 2;
    if (lossFrom(middle) <= allowed) low = middle;
    else high = middle;
  }
  return {
    coverDays: base.coverDays,
    actNowUsd: base.lostProfitUsd,
    waitUsd,
    decideByDay: low,
  };
}

interface Plan {
  net: IndexedNetwork;
  /** Days at which something changes: a site returns or a backup starts. */
  ends: number[];
  /** Whether a source can run in the stage that ends at `ends[p]`. */
  sources: Source[];
  stockWeeks(item: string): number;
}

interface Source {
  item: string;
  /** Set for real sites, so that a plant's shared limit applies. */
  site: string | null;
  /** Most output a week, as a multiple of the item's normal weekly use. */
  rate: number;
  fromDay: number;
}

function planFor(
  net: IndexedNetwork,
  outages: readonly Outage[],
  changes: Changes
): Plan {
  const downUntil = new Map<string, number>();
  for (const outage of outages) {
    if (!net.site.has(outage.site)) {
      throw new Error(`Unknown site ${outage.site}.`);
    }
    const days = outage.days - (changes.recoverSooner?.[outage.site] ?? 0);
    if (days > 0) {
      const known = downUntil.get(outage.site) ?? 0;
      downUntil.set(outage.site, Math.max(known, days));
    }
  }
  const horizon = Math.max(0, ...downUntil.values());
  const moments = new Set(downUntil.values());
  const sources: Source[] = [];
  for (const link of net.network.siteItems) {
    const use = net.weeklyUse.get(link.item)!;
    if (link.weeklyMax <= 0 || use <= 0) continue;
    sources.push({
      item: link.item,
      site: link.site,
      rate: link.weeklyMax / use,
      fromDay: downUntil.get(link.site) ?? 0,
    });
  }
  for (const backup of changes.backups ?? []) {
    if (backup.share <= 0 || backup.fromDay >= horizon) continue;
    if (!net.item.has(backup.item)) {
      throw new Error(`Unknown item ${backup.item}.`);
    }
    sources.push({
      item: backup.item,
      site: null,
      rate: backup.share,
      fromDay: Math.max(0, backup.fromDay),
    });
    if (backup.fromDay > 0) moments.add(backup.fromDay);
  }
  return {
    net,
    ends: [...moments].sort((a, b) => a - b),
    sources,
    stockWeeks: (item) =>
      (net.item.get(item)!.stockDays +
        Math.max(0, changes.extraStockDays?.[item] ?? 0)) /
      7,
  };
}

type Term = readonly [variable: number, coefficient: number];
/** Variable of each source in each stage, or -1 while it is down. */
type Output = Int32Array[];

/**
 * Writes the rows shared by both questions.
 *
 * Every quantity is in weeks of that item's normal use. A battery cell bought
 * by the hundred thousand and a frame bought by the hundred then have the same
 * scale, which keeps the arithmetic accurate.
 */
class ModelBuilder {
  readonly stockRows = new Map<string, number[]>();
  private readonly objective: number[] = [];
  private readonly rows: LinearRow[] = [];

  constructor(private readonly plan: Plan) {}

  addVariable(worth: number): number {
    this.objective.push(worth);
    return this.objective.length - 1;
  }

  addRow(terms: Term[], limit: number): number {
    this.rows.push({ terms, limit });
    return this.rows.length - 1;
  }

  addOutput(stages: number): Output {
    return this.plan.sources.map((source) => {
      const variables = new Int32Array(stages).fill(-1);
      for (let p = 0; p < stages; p++) {
        const begins = this.plan.ends[p - 1] ?? 0;
        if (begins >= source.fromDay) variables[p] = this.addVariable(0);
      }
      return variables;
    });
  }

  /**
   * Caps each source and each plant. Stage lengths are known, except the last
   * one when `openEnded` names the variable that holds it.
   */
  limitOutput(output: Output, lengths: number[], openEnded?: number): void {
    const { sources, net } = this.plan;
    const stages = lengths.length + (openEnded === undefined ? 0 : 1);
    for (let p = 0; p < stages; p++) {
      const isOpen = p === lengths.length;
      const cap = (terms: Term[], rate: number) => {
        if (isOpen) this.addRow([...terms, [openEnded!, -rate]], 0);
        else this.addRow(terms, rate * lengths[p]);
      };
      const shared = new Map<string, Term[]>();
      sources.forEach((source, j) => {
        const variable = output[j][p];
        if (variable === -1) return;
        cap([[variable, 1]], source.rate);
        const limit = source.site && net.site.get(source.site)!.weeklyLimit;
        // Only finished products pass down the assembly line.
        if (!limit || net.item.get(source.item)!.kind !== 'product') return;
        const terms = shared.get(source.site!) ?? [];
        terms.push([variable, net.weeklyUse.get(source.item)! / limit]);
        shared.set(source.site!, terms);
      });
      for (const terms of shared.values()) cap(terms, 1);
    }
    if (openEnded !== undefined) {
      const stage = lengths.length;
      const full = (this.plan.ends[stage] - (this.plan.ends[stage - 1] ?? 0)) / 7;
      if (Number.isFinite(full)) this.addRow([[openEnded, 1]], full);
    }
  }

  /** Used so far may not exceed stock plus made so far. */
  balance(
    item: string,
    stage: number,
    output: Output,
    use: (stage: number) => Term[],
    alreadyUsed: number
  ): void {
    const terms: Term[] = [];
    for (let q = 0; q <= stage; q++) {
      terms.push(...use(q));
      this.plan.sources.forEach((source, j) => {
        if (source.item === item && output[j][q] !== -1) {
          terms.push([output[j][q], -1]);
        }
      });
    }
    const row = this.addRow(terms, this.plan.stockWeeks(item) - alreadyUsed);
    const known = this.stockRows.get(item);
    if (known) known.push(row);
    else this.stockRows.set(item, [row]);
  }

  balanceParts(output: Output, stages: number): void {
    const { net, sources } = this.plan;
    for (const part of net.order) {
      if (part.kind === 'product') continue;
      const need = net.weeklyUse.get(part.code)!;
      if (need <= 0) continue;
      const perParent = new Map<string, number>();
      for (const line of net.usedBy.get(part.code) ?? []) {
        const share = (line.quantity * net.weeklyUse.get(line.parent)!) / need;
        perParent.set(line.parent, (perParent.get(line.parent) ?? 0) + share);
      }
      const use = (q: number): Term[] => {
        const terms: Term[] = [];
        sources.forEach((source, j) => {
          const share = perParent.get(source.item);
          if (share && output[j][q] !== -1) terms.push([output[j][q], share]);
        });
        return terms;
      };
      for (let p = 0; p < stages; p++) {
        this.balance(part.code, p, output, use, 0);
      }
    }
  }

  solve() {
    return solve({ objective: this.objective, rows: this.rows });
  }
}
