import {
  daysUntilLoss,
  lostProfit,
  yearlySpendUsd,
  type IndexedNetwork,
  type Outage,
  type Site,
} from '@rayfin-app/shared';

export interface WeakPoint {
  site: Site;
  /** Down for as long as it takes to rebuild. */
  outage: Outage;
  lossUsd: number;
  /** Days before the first lost sale. Null when there never is one. */
  coverDays: number | null;
  spendUsd: number;
}

/** Every site stopped for its rebuild time, the costliest first. */
export function weakPoints(net: IndexedNetwork): WeakPoint[] {
  return net.network.sites
    .map((site) => {
      const outage = { site: site.code, days: site.recoverDays };
      return {
        site,
        outage,
        lossUsd: lostProfit(net, [outage]),
        coverDays: daysUntilLoss(net, [{ ...outage, days: Infinity }]),
        spendUsd: yearlySpendUsd(net, site.code),
      };
    })
    .sort(
      (a, b) =>
        b.lossUsd - a.lossUsd ||
        (a.coverDays ?? Infinity) - (b.coverDays ?? Infinity)
    );
}
