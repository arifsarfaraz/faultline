import {
  actionWindow,
  assess,
  checkChange,
  cleanText,
  estimateImpact,
  findReplay,
  impactOn,
  incidentKey,
  indexNetwork,
  NAME_MAX,
  sampleNetwork,
  type FeedReport,
  type IncidentEntryRecord,
  type IncidentRecord,
  type NetworkRecords,
} from '@rayfin-app/shared';

import type { Backend, LiveHazard, SavedScenario } from './types';

interface DemoOptions {
  /** A function when they are still on their way. */
  hazards?: LiveHazard[] | (() => Promise<LiveHazard[]>);
  feeds?: () => Promise<FeedReport[]>;
}

/**
 * The whole app without Fabric, for tests and for trying it offline.
 *
 * It applies the same shared rules as the server, but nothing here is enforced:
 * it is one person's memory, gone on reload.
 */
export function demoBackend({ hazards = [], feeds }: DemoOptions = {}): Backend {
  const net = indexNetwork(sampleNetwork());
  const readHazards = async () =>
    typeof hazards === 'function' ? hazards() : hazards;
  const incidents: IncidentRecord[] = [];
  const entries: IncidentEntryRecord[] = [];
  let scenarios: SavedScenario[] = [];
  const me = { profileId: crypto.randomUUID(), displayName: 'You' };

  const log = (
    incident: IncidentRecord,
    entry: Pick<IncidentEntryRecord, 'kind'> & Partial<IncidentEntryRecord>
  ) => {
    entries.push({
      id: crypto.randomUUID(),
      incident_id: incident.id,
      version: incident.version,
      body: null,
      days: null,
      lossUsd: null,
      actorProfileId: me.profileId,
      actorName: me.displayName,
      at: new Date(),
      ...entry,
    });
  };

  return {
    isDemo: true,
    network: async () => recordsOf(),
    hazards: readHazards,
    incidents: async () => incidents.map((incident) => ({ ...incident })),
    entries: async (id) => entries.filter((e) => e.incident_id === id),
    scenarios: async () => [...scenarios],

    async refresh() {
      const known = await readHazards();
      const checkedAt = new Date().toISOString();
      const feed = (source: string, count: number): FeedReport => ({
        source,
        status: 'ok',
        checkedAt,
        succeededAt: checkedAt,
        itemCount: count,
        message: null,
      });
      const quakes = known.filter((h) => h.kind === 'quake').length;
      return {
        me: { ...me },
        feeds: (await feeds?.()) ?? [
          feed('gdacs', known.length - quakes),
          feed('usgs', quakes),
        ],
      };
    },

    async setMyName(wanted) {
      const name = cleanText(wanted, NAME_MAX);
      if (!name) {
        return { ok: false, code: 'invalid', message: 'Enter a name first.' };
      }
      me.displayName = name;
      return { ok: true, displayName: name };
    },

    async openIncident(hazardKey, siteCode, isDrill) {
      const live = (await readHazards()).find((h) => h.key === hazardKey);
      const hazard = isDrill ? findReplay(hazardKey) : live;
      const site = net.site.get(siteCode);
      if (!hazard) {
        return { ok: false, code: 'unknown-event', message: 'No such event.' };
      }
      if (!site) {
        return { ok: false, code: 'unknown-site', message: 'No such site.' };
      }
      const band = live?.matches ? (live.matches[siteCode] ?? null) : undefined;
      const impact = impactOn(site, hazard, isDrill ? undefined : band);
      if (!impact) {
        return { ok: false, code: 'not-touched', message: 'Not touched.' };
      }
      const key = incidentKey(isDrill, hazardKey, siteCode);
      const known = incidents.find((i) => i.key === key);
      if (known) return { ok: true, incidentId: known.id, isNew: false };

      const estimate = estimateImpact(net, impact);
      const now = new Date();
      const incident: IncidentRecord = {
        id: crypto.randomUUID(),
        key,
        isDrill,
        hazardKey,
        hazardKind: hazard.kind,
        hazardTitle: hazard.title,
        hazardAt: new Date(hazard.startedAt),
        hazardUrl: hazard.url,
        hazardLat: hazard.lat,
        hazardLon: hazard.lon,
        magnitude: hazard.magnitude,
        depthKm: hazard.depthKm,
        siteCode,
        siteName: site.name,
        distanceKm: impact.distanceKm,
        mmi: impact.shaking?.mmi ?? null,
        band: impact.band,
        daysLow: estimate.days?.low ?? null,
        daysLikely: estimate.days?.likely ?? null,
        daysHigh: estimate.days?.high ?? null,
        lossLowUsd: estimate.lossUsd?.low ?? null,
        lossLikelyUsd: estimate.lossUsd?.likely ?? null,
        lossHighUsd: estimate.lossUsd?.high ?? null,
        coverDays: estimate.coverDays,
        decideByDay: estimate.window?.decideByDay ?? null,
        lossIfWaitUsd: estimate.window?.waitUsd ?? null,
        daysConfirmed: null,
        lossConfirmedUsd: null,
        confirmedAt: null,
        status: 'open',
        ownerProfileId: me.profileId,
        ownerName: me.displayName,
        version: 1,
        openedAt: now,
        updatedAt: now,
        closedAt: null,
      };
      incidents.unshift(incident);
      log(incident, {
        kind: 'opened',
        days: incident.daysLikely,
        lossUsd: incident.lossLikelyUsd,
      });
      return { ok: true, incidentId: incident.id, isNew: true };
    },

    async updateIncident({ entryId, incidentId, version, action, note, days }) {
      const incident = incidents.find((i) => i.id === incidentId);
      if (!incident) {
        return { ok: false, code: 'not-found', message: 'No such incident.' };
      }
      const known = entries.find((e) => e.id === entryId);
      if (known) return { ok: true, version: known.version };
      if (incident.version !== version) {
        return {
          ok: false,
          code: 'stale',
          message: 'Someone else changed this incident while you had it open.',
        };
      }
      const change = checkChange(
        incident.status,
        {
          wasContacted: entries.some(
            (e) => e.incident_id === incidentId && e.kind === 'contacted'
          ),
          hasAnswer: incident.daysConfirmed != null,
        },
        { action, note, days }
      );
      if (!change.ok) return change;
      const openKey = incidentKey(
        incident.isDrill,
        incident.hazardKey,
        incident.siteCode
      );
      if (
        change.action === 'reopen' &&
        incidents.some((other) => other.key === openKey)
      ) {
        return {
          ok: false,
          code: 'not-allowed',
          message: 'A newer incident is already open for this site and event.',
        };
      }

      let lossUsd: number | null = null;
      if (change.action === 'confirm') {
        const outages = [{ site: incident.siteCode, days: change.days! }];
        const result = assess(net, outages);
        const window = actionWindow(net, outages, result);
        lossUsd = result.lostProfitUsd;
        incident.daysConfirmed = change.days;
        incident.lossConfirmedUsd = lossUsd;
        incident.confirmedAt = new Date();
        incident.decideByDay = window?.decideByDay ?? null;
        incident.lossIfWaitUsd = window?.waitUsd ?? null;
      }
      if (change.action === 'assign') {
        incident.ownerProfileId = me.profileId;
        incident.ownerName = me.displayName;
      }
      const isClosed = change.status === 'closed';
      incident.key = isClosed ? `${openKey}|${incident.id}` : openKey;
      incident.status = change.status;
      incident.version++;
      incident.updatedAt = new Date();
      incident.closedAt = isClosed ? (incident.closedAt ?? new Date()) : null;
      log(incident, {
        id: entryId,
        kind: change.entry,
        body: change.note,
        days: change.days,
        lossUsd,
      });
      return { ok: true, version: incident.version };
    },

    async saveScenario(draft) {
      scenarios = [{ ...draft, updatedAt: new Date() }, ...scenarios];
    },

    async deleteScenario(id) {
      scenarios = scenarios.filter((s) => s.id !== id);
    },
  };
}

/** The sample as table rows, with its codes standing in for ids. */
function recordsOf(): NetworkRecords {
  const { sites, items, bom, siteItems } = sampleNetwork();
  return {
    sites: sites.map((s) => ({ id: s.code, ...s })),
    items: items.map((i) => ({ id: i.code, ...i })),
    bom: bom.map(({ parent, child, quantity }) => {
      const pair = `${parent}>${child}`;
      return { id: pair, pair, parent_id: parent, child_id: child, quantity };
    }),
    siteItems: siteItems.map(({ site, item, share, weeklyMax }) => {
      const pair = `${site}>${item}`;
      return { id: pair, pair, site_id: site, item_id: item, share, weeklyMax };
    }),
  };
}
