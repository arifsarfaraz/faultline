import {
  actionWindow,
  assess,
  estimateImpact,
  findReplay,
  impactOn,
  lostProfit,
  nearMisses,
  type Assessment,
  type DaysDown,
  type Estimate,
  type Hazard,
  type Impact,
  type IncidentRecord,
  type IndexedNetwork,
  type NearMiss,
  type Outage,
  type Site,
  type Window,
} from '@rayfin-app/shared';

/** A hazard, with any site matches made earlier against its full outline. */
export type KnownHazard = Hazard & {
  matches?: Readonly<Record<string, number>> | null;
  /** Local date of a past event, `2016-04-16`. */
  day?: string;
};

/** One event at one of our sites, before anything is priced. */
interface Hit {
  site: Site;
  hazard: KnownHazard;
  impact: Impact;
  incident: IncidentRecord | null;
  /** What the site told us, else the estimate. */
  days: DaysDown | null;
  /** It should be back by now, but nobody has said so. */
  isOverdue: boolean;
}

/** One of our sites, touched by one event. */
export interface TouchedSite extends Omit<Hit, 'days'> {
  /** Follows from what the site told us, once it has. */
  estimate: Estimate;
  /**
   * `exposed`: sales would be lost. `covered`: stock and other makers bridge the
   * likely days. `unknown`: only the site can say. `handled`: incident closed.
   */
  state: 'exposed' | 'covered' | 'unknown' | 'handled';
}

export interface Situation {
  /** The most urgent first. */
  touched: TouchedSite[];
  /** Everything down at once. Less than the sum, because losses overlap. */
  together: DaysDown | null;
  /** What is down, and for how long, behind `together.likely`. */
  outages: Outage[];
  assessment: Assessment | null;
  /** The last day to act for all of them, when one event stopped them all. */
  deadline: Window | null;
  closestCalls: NearMiss[];
  /** Storms and floods whose area is not known, so a site may be inside. */
  unread: KnownHazard[];
}

/**
 * What a set of hazards means for the network today.
 *
 * `incidents` must be the ones that belong here: live ones for the live feeds,
 * drills for a replay. An open one counts even when its event no longer does,
 * because a feed forgets in a week and its first records can change. Pass `now`
 * for live events, so that an outage does not count for ever.
 */
export function readSituation(
  net: IndexedNetwork,
  hazards: readonly KnownHazard[],
  incidents: readonly IncidentRecord[],
  now: number | null = null
): Situation {
  const { sites } = net.network;
  const hits: Hit[] = [];
  for (const hazard of hazards) {
    for (const site of sites) {
      const known = hazard.matches ? (hazard.matches[site.code] ?? null) : undefined;
      const impact = impactOn(site, hazard, known);
      if (impact) {
        const incident = latestFor(incidents, hazard.key, site.code);
        hits.push(hitFrom(site, hazard, impact, incident, now));
      }
    }
  }
  for (const incident of incidents) {
    const { status, siteCode, hazardKey } = incident;
    const isListed = hits.some(
      (hit) => hit.site.code === siteCode && hit.hazard.key === hazardKey
    );
    const site = net.site.get(siteCode);
    if (status === 'closed' || isListed || !site) continue;
    const { hazard, impact } = remembered(incident);
    hits.push(hitFrom(site, hazard, impact, incident, now));
  }

  const touched = sites
    .flatMap((site) =>
      mostUrgent(
        net,
        hits.filter((hit) => hit.site === site && !isSettled(hit, incidents))
      )
    )
    .sort((a, b) => weight(b) - weight(a));
  const down = touched.filter((t) => t.state === 'exposed' || t.state === 'covered');
  const outagesFor = (pick: keyof DaysDown) =>
    down.map((t) => ({ site: t.site.code, days: t.estimate.days![pick] }));
  const outages = outagesFor('likely');
  const assessment = down.length > 0 ? assess(net, outages) : null;
  const isOneEvent = down.every((t) => t.hazard.key === down[0].hazard.key);
  return {
    touched,
    outages,
    assessment,
    deadline:
      assessment && isOneEvent
        ? deadlineOf(actionWindow(net, outages, assessment))
        : null,
    together: assessment && {
      low: lostProfit(net, outagesFor('low')),
      likely: assessment.lostProfitUsd,
      high: lostProfit(net, outagesFor('high')),
    },
    closestCalls: nearMisses(sites, hazards, 5),
    unread: hazards.filter(
      ({ kind, matches }) =>
        (kind === 'cyclone' || kind === 'flood') && matches === null
    ),
  };
}

/** The newest one counts. A closed incident can be followed by another. */
function latestFor(
  incidents: readonly IncidentRecord[],
  hazardKey: string,
  siteCode: string
): IncidentRecord | null {
  return incidents
    .filter((i) => i.hazardKey === hazardKey && i.siteCode === siteCode)
    .reduce<IncidentRecord | null>(
      (latest, i) => (latest && latest.openedAt >= i.openedAt ? latest : i),
      null
    );
}

const DAY = 86_400_000;

/**
 * When the clock started at the sites a live event stopped, if anybody knows.
 *
 * Only an earthquake says so. A storm starts days before it gets anywhere, and
 * nobody plans by the dates of a replay.
 */
export function dayZeroOf({ kind, startedAt, day }: KnownHazard): string | null {
  return kind === 'quake' && !day ? startedAt : null;
}

function hitFrom(
  site: Site,
  hazard: KnownHazard,
  impact: Impact,
  incident: IncidentRecord | null,
  now: number | null
): Hit {
  const answer = incident?.daysConfirmed ?? null;
  const days =
    answer === null
      ? impact.days
      : { low: answer, likely: answer, high: answer };
  const start = dayZeroOf(hazard);
  return {
    site,
    hazard,
    impact,
    incident,
    days,
    isOverdue:
      now !== null &&
      days !== null &&
      start !== null &&
      now > Date.parse(start) + days.high * DAY,
  };
}

/**
 * Whether a site already spoke for this event.
 *
 * Its answer, or the closing of its incident, also covers weaker events that
 * came before: they are part of what it answered. Without this, any aftershock
 * would throw the answer away. A stronger or later one needs a new answer.
 */
function isSettled(
  { site, hazard, impact, incident }: Hit,
  incidents: readonly IncidentRecord[]
): boolean {
  if (incident || !impact.days) return false;
  const { likely } = impact.days;
  const began = Date.parse(hazard.startedAt);
  return incidents.some((other) => {
    const spokeAt = other.closedAt ?? other.confirmedAt;
    return (
      other.siteCode === site.code &&
      spokeAt != null &&
      began <= spokeAt.getTime() &&
      likely <= (other.daysLikely ?? Infinity)
    );
  });
}

/**
 * The one event to show for a site, if there is any.
 *
 * Loss only grows with days, so of all events with a number of days only the
 * longest has to be priced. After a great earthquake there can be dozens.
 */
function mostUrgent(net: IndexedNetwork, hits: readonly Hit[]): TouchedSite[] {
  const open = hits.filter((hit) => hit.incident?.status !== 'closed');
  const canTell = (hit: Hit) => hit.days !== null && !hit.isOverdue;
  const length = ({ days }: Hit) => days!.likely + days!.high / 1e5;
  const longest = open
    .filter(canTell)
    .sort((a, b) => length(b) - length(a))[0];
  const asking = open.find((hit) => !canTell(hit));
  const candidates = open.length > 0 ? [longest, asking] : [hits[0]];
  return candidates
    .filter((hit) => hit !== undefined)
    .map((hit) => price(net, hit))
    .sort((a, b) => weight(b) - weight(a))
    .slice(0, 1);
}

function price(net: IndexedNetwork, { days, ...hit }: Hit): TouchedSite {
  const estimate = estimateImpact(net, { site: hit.site.code, days });
  const state =
    hit.incident?.status === 'closed'
      ? 'handled'
      : !days || hit.isOverdue
        ? 'unknown'
        : estimate.lossUsd!.likely > 0
          ? 'exposed'
          : 'covered';
  return { ...hit, estimate, state };
}

/** The event as the incident kept it, for when the feed has forgotten. */
export function hazardOf(incident: IncidentRecord): KnownHazard {
  const at = incident.hazardAt.toISOString();
  return {
    key: incident.hazardKey,
    kind: incident.hazardKind,
    title: incident.hazardTitle,
    lat: incident.hazardLat,
    lon: incident.hazardLon,
    magnitude: incident.magnitude ?? null,
    depthKm: incident.depthKm ?? null,
    windKph: null,
    alert: null,
    startedAt: at,
    updatedAt: at,
    url: incident.hazardUrl,
    bands: [],
    day: incident.isDrill ? findReplay(incident.hazardKey)?.day : undefined,
  };
}

function remembered(incident: IncidentRecord): Pick<Hit, 'hazard' | 'impact'> {
  const { daysLow, daysLikely, daysHigh, mmi } = incident;
  return {
    hazard: hazardOf(incident),
    impact: {
      site: incident.siteCode,
      hazardKey: incident.hazardKey,
      distanceKm: incident.distanceKm,
      shaking: mmi != null ? { mmi, sigma: 0 } : null,
      band: incident.band ?? null,
      days:
        daysLow != null && daysLikely != null && daysHigh != null
          ? { low: daysLow, likely: daysLikely, high: daysHigh }
          : null,
    },
  };
}

/** Order of attention: money first, then the unknown, then the covered. */
function weight({ state, estimate }: TouchedSite): number {
  if (state === 'handled') return -1;
  if (state === 'unknown') return 0.5;
  const { likely, high } = estimate.lossUsd!;
  return likely > 0 ? 1 + likely : high > 0 ? 0.6 : estimate.days!.likely / 1e4;
}

/** Null when acting early would change the loss by less than a percent. */
export function deadlineOf(window: Window | null): Window | null {
  return window && window.waitUsd > window.actNowUsd * 1.01 ? window : null;
}

export interface Flow {
  from: string;
  to: string;
  /** Steps from the first site: 1 is a direct customer. */
  step: number;
}

/**
 * Who receives what a site makes, step by step until the assembly plants.
 *
 * Each pair is listed once, at the earliest step it is reached.
 */
export function supplyFlow(net: IndexedNetwork, site: string): Flow[] {
  const flows = new Map<string, Flow>();
  let items = new Set((net.makes.get(site) ?? []).map((link) => link.item));
  let from = new Map([...items].map((item) => [item, [site]]));
  for (let step = 1; items.size > 0 && step < 12; step++) {
    const nextItems = new Set<string>();
    const nextFrom = new Map<string, string[]>();
    for (const item of items) {
      for (const { parent } of net.usedBy.get(item) ?? []) {
        const users = (net.makers.get(parent) ?? []).map((m) => m.site);
        for (const sender of from.get(item)!) {
          for (const user of users) {
            const key = `${sender}>${user}`;
            if (sender !== user && !flows.has(key)) {
              flows.set(key, { from: sender, to: user, step });
            }
          }
        }
        nextItems.add(parent);
        nextFrom.set(parent, [
          ...new Set([...(nextFrom.get(parent) ?? []), ...users]),
        ]);
      }
    }
    items = nextItems;
    from = nextFrom;
  }
  return [...flows.values()];
}
