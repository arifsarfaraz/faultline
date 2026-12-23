import type { Alert, HazardKind } from './hazards/types.js';
import type { ItemKind, SiteKind } from './network/types.js';

/** Rows as the data API returns them. One interface per table. */
export interface SiteRecord {
  id: string;
  code: string;
  name: string;
  place: string;
  country: string;
  lat: number;
  lon: number;
  kind: SiteKind;
  recoverDays: number;
  weeklyLimit?: number | null;
}

export interface ItemRecord {
  id: string;
  code: string;
  name: string;
  kind: ItemKind;
  stockDays: number;
  unitCostUsd: number;
  weeklyDemand: number;
  unitProfitUsd: number;
}

export interface BomLineRecord {
  id: string;
  pair: string;
  parent_id: string;
  child_id: string;
  quantity: number;
}

export interface SiteItemRecord {
  id: string;
  pair: string;
  site_id: string;
  item_id: string;
  share: number;
  weeklyMax: number;
}

export interface HazardEventRecord {
  id: string;
  key: string;
  kind: HazardKind;
  title: string;
  lat: number;
  lon: number;
  magnitude?: number | null;
  depthKm?: number | null;
  windKph?: number | null;
  alert?: Alert | null;
  startedAt: Date;
  updatedAt: Date;
  url: string;
  outline?: string | null;
  matches?: string | null;
}

export type FeedSource = 'usgs' | 'gdacs';

export interface FeedStatusRecord {
  id: string;
  source: string;
  status: 'ok' | 'failed';
  checkedAt: Date;
  succeededAt?: Date | null;
  itemCount: number;
  message?: string | null;
  leaseUntil?: Date | null;
}

export interface ProfileRecord {
  id: string;
  displayName: string;
  createdAt: Date;
  updatedAt: Date;
}

export const INCIDENT_STATUSES = [
  'open',
  'contacted',
  'confirmed',
  'closed',
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];

export interface IncidentRecord {
  id: string;
  key: string;
  isDrill: boolean;
  hazardKey: string;
  hazardKind: HazardKind;
  hazardTitle: string;
  hazardAt: Date;
  hazardUrl: string;
  hazardLat: number;
  hazardLon: number;
  magnitude?: number | null;
  depthKm?: number | null;
  siteCode: string;
  siteName: string;
  distanceKm: number;
  mmi?: number | null;
  band?: number | null;
  daysLow?: number | null;
  daysLikely?: number | null;
  daysHigh?: number | null;
  lossLowUsd?: number | null;
  lossLikelyUsd?: number | null;
  lossHighUsd?: number | null;
  daysConfirmed?: number | null;
  lossConfirmedUsd?: number | null;
  /** When the site's latest answer came in. */
  confirmedAt?: Date | null;
  coverDays?: number | null;
  decideByDay?: number | null;
  lossIfWaitUsd?: number | null;
  status: IncidentStatus;
  ownerProfileId?: string | null;
  ownerName?: string | null;
  version: number;
  openedAt: Date;
  updatedAt: Date;
  closedAt?: Date | null;
}

export type EntryKind =
  | 'opened'
  | 'owner'
  | 'contacted'
  | 'confirmed'
  | 'note'
  | 'closed'
  | 'reopened';

export interface IncidentEntryRecord {
  id: string;
  incident_id: string;
  version: number;
  kind: EntryKind;
  body?: string | null;
  days?: number | null;
  lossUsd?: number | null;
  actorProfileId: string;
  actorName: string;
  at: Date;
}

export type ScenarioKind = 'quake' | 'outage';

export interface ScenarioRecord {
  id: string;
  name: string;
  kind: ScenarioKind;
  definition: string;
  lostProfitUsd: number;
  owner_id: string;
  createdAt: Date;
  updatedAt: Date;
}

export type UniversalAppSchema = {
  Site: SiteRecord;
  Item: ItemRecord;
  BomLine: BomLineRecord;
  SiteItem: SiteItemRecord;
  HazardEvent: HazardEventRecord;
  FeedStatus: FeedStatusRecord;
  Profile: ProfileRecord;
  Incident: IncidentRecord;
  IncidentEntry: IncidentEntryRecord;
  Scenario: ScenarioRecord;
};
