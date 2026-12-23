export type SiteKind = 'supplier' | 'plant';
export type ItemKind = 'part' | 'product';

export interface Site {
  code: string;
  name: string;
  place: string;
  country: string;
  lat: number;
  lon: number;
  kind: SiteKind;
  /** Days to full output after a complete stop. */
  recoverDays: number;
  /** Most finished products a week, all together. Null for suppliers. */
  weeklyLimit: number | null;
}

export interface Item {
  code: string;
  name: string;
  kind: ItemKind;
  /** Days of normal use held in stock across the network. */
  stockDays: number;
  unitCostUsd: number;
  /** Products only; zero for parts. */
  weeklyDemand: number;
  /** Profit lost with each sale. Products only; zero for parts. */
  unitProfitUsd: number;
}

/** One parent needs `quantity` of the child. */
export interface BomLine {
  parent: string;
  child: string;
  quantity: number;
}

/** A site can make an item. */
export interface SiteItem {
  site: string;
  item: string;
  /** Usual share of the item's supply, 0 to 1. */
  share: number;
  /** Most units a week when pushed. */
  weeklyMax: number;
}

export interface Network {
  sites: Site[];
  items: Item[];
  bom: BomLine[];
  siteItems: SiteItem[];
}
