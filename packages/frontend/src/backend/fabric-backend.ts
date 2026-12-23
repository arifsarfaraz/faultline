import {
  unpackBands,
  type HazardEventRecord,
  type IncidentEntryRecord,
  type IncidentRecord,
} from '@rayfin-app/shared';

import type { AppClient } from '@/lib/rayfin-client';

import { hedged } from './hedged';
import type { Backend, LiveHazard } from './types';

/** The data API answers with at most 100 rows unless asked for more. */
const ALL = 1000;
/**
 * A row as the data client hands it over: times are text, and true or false may
 * be too. Everything below turns those into what the app expects.
 */
type Wire<T> = {
  [K in keyof T]: Extract<T[K], Date> extends never
    ? Extract<T[K], boolean> extends never
      ? T[K]
      : T[K] | 'true' | 'false'
    : T[K] | string;
};

/** Closed incidents and drills to list, the newest first. */
const RECENT = 500;
const TIMEOUT = { timeoutMs: 40_000 };
/** After this long without an answer, a call is sent again. Most need 0.3 s. */
const SLOW = 2500;
/** Longer, because the server may be reading both feeds. */
const SLOW_REFRESH = 10_000;

const get = <T>(query: { execute: () => Promise<T> }) =>
  hedged(() => query.execute(), SLOW);

/** Reads tables through the data API. Changes go through server functions. */
export function fabricBackend(client: AppClient, accountId: string): Backend {
  const { data, functions } = client;
  const incidents = () =>
    data.Incident.select([
      'id', 'key', 'isDrill', 'hazardKey', 'hazardKind', 'hazardTitle',
      'hazardAt', 'hazardUrl', 'hazardLat', 'hazardLon', 'magnitude',
      'depthKm', 'siteCode', 'siteName', 'distanceKm', 'mmi', 'band',
      'daysLow', 'daysLikely', 'daysHigh', 'lossLowUsd', 'lossLikelyUsd',
      'lossHighUsd', 'coverDays', 'decideByDay', 'lossIfWaitUsd',
      'daysConfirmed', 'lossConfirmedUsd', 'confirmedAt', 'status',
      'ownerProfileId', 'ownerName', 'version', 'openedAt', 'updatedAt',
      'closedAt',
    ]).orderBy({ openedAt: 'desc' });
  return {
    isDemo: false,

    async network() {
      const [sites, items, bom, siteItems] = await Promise.all([
        get(data.Site.select([
          'id', 'code', 'name', 'place', 'country', 'lat', 'lon', 'kind',
          'recoverDays', 'weeklyLimit',
        ]).first(ALL)),
        get(data.Item.select([
          'id', 'code', 'name', 'kind', 'stockDays', 'unitCostUsd',
          'weeklyDemand', 'unitProfitUsd',
        ]).first(ALL)),
        get(data.BomLine.select([
          'id', 'pair', 'parent_id', 'child_id', 'quantity',
        ]).first(ALL)),
        get(data.SiteItem.select([
          'id', 'pair', 'site_id', 'item_id', 'share', 'weeklyMax',
        ]).first(ALL)),
      ]);
      return { sites, items, bom, siteItems };
    },

    async hazards() {
      const rows = await get(data.HazardEvent.select([
        'id', 'key', 'kind', 'title', 'lat', 'lon', 'magnitude', 'depthKm',
        'windKph', 'alert', 'startedAt', 'updatedAt', 'url', 'outline', 'matches',
      ]).orderBy({ startedAt: 'desc' }).first(ALL));
      return rows.map(toHazard);
    },

    async incidents() {
      // Read apart, so that no number of drills can push out a live incident
      // that somebody still has to deal with.
      const [open, closed, drills] = await Promise.all([
        get(incidents()
          .where({ isDrill: { eq: false }, status: { neq: 'closed' } })
          .first(ALL)),
        get(incidents()
          .where({ isDrill: { eq: false }, status: { eq: 'closed' } })
          .first(RECENT)),
        get(incidents().where({ isDrill: { eq: true } }).first(RECENT)),
      ]);
      return [...open, ...closed, ...drills].map(toIncident);
    },

    async entries(incidentId) {
      const rows = await get(data.IncidentEntry.select([
        'id', 'incident_id', 'version', 'kind', 'body', 'days', 'lossUsd',
        'actorProfileId', 'actorName', 'at',
      ])
        .where({ incident_id: { eq: incidentId } })
        .orderBy({ version: 'asc' })
        .first(ALL));
      return rows.map(toEntry);
    },

    async scenarios() {
      const rows = await get(data.Scenario.select([
        'id', 'name', 'kind', 'definition', 'lostProfitUsd', 'updatedAt',
      ]).orderBy({ updatedAt: 'desc' }).first(ALL));
      return rows.map((row) => ({ ...row, updatedAt: new Date(row.updatedAt) }));
    },

    refresh: (suggestedName) =>
      hedged(
        () => functions.refresh.invoke({ suggestedName }, TIMEOUT),
        SLOW_REFRESH
      ),
    setMyName: (name) =>
      hedged(() => functions.setMyName.invoke({ name }, TIMEOUT), SLOW),
    openIncident: (hazardKey, siteCode, isDrill) =>
      hedged(
        () =>
          functions.openIncident.invoke({ hazardKey, siteCode, isDrill }, TIMEOUT),
        SLOW
      ),
    updateIncident: (request) =>
      hedged(() => functions.updateIncident.invoke({ ...request }, TIMEOUT), SLOW),

    async saveScenario(draft) {
      const now = new Date();
      const row = { ...draft, owner_id: accountId, createdAt: now, updatedAt: now };
      try {
        await hedged(() => data.Scenario.create(row), SLOW);
      } catch (error) {
        // Then an earlier try did save it, and only the answer was lost.
        if (!/unique value already exists/.test(String(error))) throw error;
      }
    },

    async deleteScenario(id) {
      await hedged(() => data.Scenario.delete({ id }), SLOW);
    },
  };
}

function toHazard(row: Wire<HazardEventRecord>): LiveHazard {
  return {
    key: row.key,
    kind: row.kind,
    title: row.title,
    lat: row.lat,
    lon: row.lon,
    magnitude: row.magnitude ?? null,
    depthKm: row.depthKm ?? null,
    windKph: row.windKph ?? null,
    alert: row.alert ?? null,
    startedAt: new Date(row.startedAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    url: row.url,
    bands: unpackBands(row.outline),
    matches: row.matches ? JSON.parse(row.matches) : null,
  };
}

function toIncident(row: Wire<IncidentRecord>): IncidentRecord {
  return {
    ...row,
    isDrill: row.isDrill === true || row.isDrill === 'true',
    hazardAt: new Date(row.hazardAt),
    openedAt: new Date(row.openedAt),
    updatedAt: new Date(row.updatedAt),
    confirmedAt: row.confirmedAt ? new Date(row.confirmedAt) : null,
    closedAt: row.closedAt ? new Date(row.closedAt) : null,
  };
}

function toEntry(row: Wire<IncidentEntryRecord>): IncidentEntryRecord {
  return { ...row, at: new Date(row.at) };
}
