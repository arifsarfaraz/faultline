import {
  INTENSITY_RANGE,
  numeral,
  type FeedReport,
  type Hazard,
  type IncidentEntryRecord,
  type IncidentRecord,
  type IndexedNetwork,
  type Option,
  OPTION,
  type Site,
} from '@rayfin-app/shared';

import type { KnownHazard, TouchedSite } from '@/model/situation';
import { date, dayRange, days, km, listOf, lowerFirst, money, percent } from '@/ui/format';

const FEEDS: Record<string, { name: string; what: string; one: string }> = {
  usgs: {
    name: 'USGS',
    what: 'earthquakes from the last 7 days',
    one: 'earthquake',
  },
  gdacs: {
    name: 'GDACS',
    what: 'storms, floods and volcanoes',
    one: 'storm, flood or volcano',
  },
};

export const feedWords = (source: string) =>
  FEEDS[source] ?? { name: source, what: 'hazards', one: 'event' };

/** What the live picture would miss while a feed is silent. */
export function feedGaps(feeds: readonly FeedReport[]): string[] {
  return feeds
    .filter((feed) => feed.status === 'failed')
    .map((feed) => feedWords(feed.source))
    .map(
      ({ name, one }) =>
        `${name} is not answering, so a new ${one} would be missing here.`
    );
}

/** Everyday words USGS uses for each intensity. */
const STRENGTH = [
  '', 'not felt', 'weak', 'weak', 'light', 'moderate', 'strong', 'very strong',
  'severe', 'violent', 'extreme',
];

/** `VIII, severe`, or `VIII (7.7), severe` when it lies between two steps. */
export function shakingWords(mmi: number): string {
  const shown = Math.min(10, Math.max(1, Math.round(mmi * 10) / 10));
  const exact = Number.isInteger(shown) ? '' : ` (${shown})`;
  return `${numeral(shown)}${exact}, ${STRENGTH[Math.round(shown)]}`;
}

/** `Magnitude 7.0, near Kumamoto, Japan`, `Typhoon Yagi`. */
export function eventName({
  kind,
  title,
  magnitude,
}: Pick<Hazard, 'kind' | 'title' | 'magnitude'>): string {
  if (kind !== 'quake' || magnitude === null) return title;
  // USGS also writes "9 km S of Hsinchu", "Near the coast of Peru" and "East of
  // Hokkaido", which already say where.
  const isPlaced = /^(\d+ ?km|near|off|(north|south|east|west)\w* of)\b/i.test(title);
  return `Magnitude ${magnitude.toFixed(1)}, ${isPlaced ? lowerFirst(title) : `near ${title}`}`;
}

/** The day people there remember it by, when it is known. */
export function eventDate({ day, startedAt }: KnownHazard): string {
  return date(day ? `${day}T12:00:00` : startedAt);
}

/** The outline of a live storm also holds the path that is still forecast. */
const isPast = ({ day }: KnownHazard) => day !== undefined;

export function effectOn({ hazard, impact }: TouchedSite): string {
  const away = km(impact.distanceKm);
  if (impact.shaking) {
    return `${away} from where the earthquake began. Shaking there: ${shakingWords(impact.shaking.mmi)}.`;
  }
  switch (hazard.kind) {
    case 'cyclone':
      return isPast(hazard)
        ? `Winds of ${impact.band} km/h passed over it.`
        : `In the path of ${impact.band} km/h winds, so far or as forecast.`;
    case 'flood':
      return 'Inside the flooded area.';
    case 'volcano':
      return `${away} from the volcano.`;
    case 'quake':
      return `${away} from where the earthquake began. One this large tears the ground for hundreds of kilometres.`;
  }
}

/** What an event is, and what the lines around it mean. */
export function eventNote(hazard: KnownHazard): string {
  const { kind, magnitude, depthKm, bands } = hazard;
  if (kind === 'cyclone' && bands.length > 0) {
    return isPast(hazard)
      ? 'Outlines: where winds passed 60, 90 and 120 km/h.'
      : 'Outlines: winds of 60, 90 and 120 km/h, so far and as forecast.';
  }
  if (kind === 'flood' && bands.length > 0) return 'Outline: the flooded area.';
  if (kind !== 'quake') return `Since ${eventDate(hazard)}.`;
  const depth = `${Math.round(depthKm ?? 10)} km deep, ${eventDate(hazard)}.`;
  return magnitude !== null && magnitude > INTENSITY_RANGE.maxMagnitude
    ? `${depth} Too large for the shaking formula, so there are no rings.`
    : `${depth} Rings: how hard the ground shook.`;
}

/** Why nobody can put a number of days on this kind of event. */
export function whyUnknown({ hazard }: TouchedSite): string {
  switch (hazard.kind) {
    case 'quake':
      return 'This earthquake is larger than the shaking formula was built for.';
    case 'cyclone':
      return 'The outline shows where the wind passes, not the damage.';
    case 'flood':
      return 'The outline shows where the water is, not the damage.';
    case 'volcano':
      return 'The record says where the volcano is, not the damage.';
  }
}

export function touchedNote({ state, estimate, isOverdue }: TouchedSite): string {
  if (state === 'handled') return 'Incident closed.';
  if (isOverdue) return 'It should be back by now. Ask the site.';
  if (state === 'unknown') return 'Touched. Only the site can say how badly.';
  const { likely } = estimate.days!;
  const loss = estimate.lossUsd!;
  const down =
    likely > 0 ? `Down about ${days(likely)}.` : 'Probably still running.';
  if (state === 'exposed') return `${down} ${money(loss.likely)} profit at risk.`;
  return loss.high > 0
    ? `${down} Likely covered, but up to ${money(loss.high)} if it takes longer.`
    : `${down} Stock and other makers cover it.`;
}

export function makesNote(net: IndexedNetwork, site: Site): string {
  const items = (net.makes.get(site.code) ?? [])
    .filter((link) => link.share > 0)
    .map((link) => net.item.get(link.item)!);
  const bikes = items.filter((i) => i.kind === 'product').map((i) => i.name);
  const parts = items
    .filter((i) => i.kind !== 'product')
    .map((i) => `the ${lowerFirst(i.name)}`);
  return `Makes ${listOf(bikes.length > 0 ? [`${listOf(bikes)} bikes`, ...parts] : parts)}.`;
}

export function daysWords({ estimate, incident }: TouchedSite): string {
  if (!estimate.days) return 'Unknown';
  if (incident?.daysConfirmed != null) {
    return `${days(incident.daysConfirmed)}, from the site`;
  }
  return dayRange(estimate.days.low, estimate.days.high);
}

/** A bike is called by its model, which needs a word more to be understood. */
export function itemName(net: IndexedNetwork, code: string): string {
  const { name, kind } = net.item.get(code)!;
  return kind === 'product' ? `${name} bike` : name;
}

/** What to change, and how. `isBrief` leaves the small print out. */
export function optionWords(
  net: IndexedNetwork,
  option: Option,
  isBrief = false
): [subject: string, change: string] {
  switch (option.kind) {
    case 'recovery':
      return [
        net.site.get(option.target)!.name,
        `back ${OPTION.recoverDays} days sooner`,
      ];
    case 'stock':
      return [
        itemName(net, option.target),
        `${OPTION.stockDays} more days in stock`,
      ];
    case 'backup':
      return [
        itemName(net, option.target),
        isBrief
          ? 'another maker on call'
          : `another maker on call, for ${percent(OPTION.backupShare)} of normal use from day ${OPTION.backupFromDay}`,
      ];
  }
}

/** The site's answer if there is one, else the first estimate. */
export function lossOf(incident: IncidentRecord): string {
  const usd = incident.lossConfirmedUsd ?? incident.lossLikelyUsd;
  if (usd == null) return 'unknown';
  if (usd > 0) return money(usd);
  const most = incident.lossConfirmedUsd == null ? incident.lossHighUsd : 0;
  return most ? `up to ${money(most)}` : 'none';
}

/** The big line above a result. `most` is the loss at the worst end. */
export function lossHeadline(usd: number, most = usd): string {
  if (usd > 0) return `${money(usd)} lost profit`;
  return most > 0 ? 'Likely no sales lost' : 'No sales lost';
}

/** What someone did, to read after their name. */
export function entryWords(entry: IncidentEntryRecord): string {
  const cost = entry.lossUsd != null ? `, ${money(entry.lossUsd)}` : '';
  switch (entry.kind) {
    case 'opened':
      return entry.days != null
        ? `opened this at ${days(entry.days)}${cost}`
        : 'opened this without an estimate';
    case 'owner':
      return 'took over';
    case 'contacted':
      return 'contacted the site';
    case 'confirmed':
      return `entered the site’s answer: ${days(entry.days ?? 0)}${cost}`;
    case 'note':
      return 'added a note';
    case 'closed':
      return 'closed this';
    case 'reopened':
      return 'reopened this';
  }
}

/** A first message to the people at the site. Their safety comes first. */
export function messageToSite(
  net: IndexedNetwork,
  site: Site,
  hazard: KnownHazard
): string {
  const parts = (net.makes.get(site.code) ?? []).map(
    (link) => `the ${lowerFirst(net.item.get(link.item)!.name)}`
  );
  return [
    `Hello,`,
    ``,
    `We saw the news: ${eventName(hazard)}, ${eventDate(hazard)}. Is everyone at ${site.name} safe?`,
    ``,
    `When you are able to, please tell us:`,
    `1. Is production running?`,
    `2. If not, how many days until full output?`,
    `3. How much finished stock of ${listOf(parts)} can still ship?`,
    ``,
    `If there is anything we can do to help, tell us that first.`,
  ].join('\n');
}
