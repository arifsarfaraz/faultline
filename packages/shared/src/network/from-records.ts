import type {
  BomLineRecord,
  ItemRecord,
  SiteItemRecord,
  SiteRecord,
} from '../records.js';
import { indexNetwork, type IndexedNetwork } from './index-network.js';

export interface NetworkRecords {
  sites: readonly SiteRecord[];
  items: readonly ItemRecord[];
  bom: readonly BomLineRecord[];
  siteItems: readonly SiteItemRecord[];
}

/** Turns table rows, which point at each other by id, into a checked network. */
export function networkFromRecords(records: NetworkRecords): IndexedNetwork {
  const site = new Map(records.sites.map((s) => [s.id, s.code]));
  const item = new Map(records.items.map((i) => [i.id, i.code]));
  // An unknown id stays as it is, and the network check then names it.
  const siteCode = (id: string) => site.get(id) ?? id;
  const itemCode = (id: string) => item.get(id) ?? id;
  // Tables have no order of their own. A fixed one keeps lists from shuffling.
  const byCode = <T extends { code: string }>(rows: readonly T[]) =>
    [...rows].sort((a, b) => (a.code < b.code ? -1 : 1));
  return indexNetwork({
    sites: byCode(records.sites).map((s) => ({
      code: s.code,
      name: s.name,
      place: s.place,
      country: s.country,
      lat: s.lat,
      lon: s.lon,
      kind: s.kind,
      recoverDays: s.recoverDays,
      weeklyLimit: s.weeklyLimit ?? null,
    })),
    items: byCode(records.items).map((i) => ({
      code: i.code,
      name: i.name,
      kind: i.kind,
      stockDays: i.stockDays,
      unitCostUsd: i.unitCostUsd,
      weeklyDemand: i.weeklyDemand,
      unitProfitUsd: i.unitProfitUsd,
    })),
    bom: records.bom.map((line) => ({
      parent: itemCode(line.parent_id),
      child: itemCode(line.child_id),
      quantity: line.quantity,
    })),
    siteItems: records.siteItems.map((link) => ({
      site: siteCode(link.site_id),
      item: itemCode(link.item_id),
      share: link.share,
      weeklyMax: link.weeklyMax,
    })),
  });
}
