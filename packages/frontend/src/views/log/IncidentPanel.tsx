import type { EntryKind, IncidentRecord } from '@rayfin-app/shared';
import { ArrowLeft } from 'lucide-react';

import { hrefTo } from '@/app/router';
import { useEntries } from '@/backend/queries';
import { hazardOf } from '@/model/situation';
import { eventDate, eventName, lossHeadline } from '@/model/words';
import { dayRange, days, duration, lowerFirst, money } from '@/ui/format';
import { IncidentCard } from '@/views/now/IncidentCard';

/** One incident: what was expected, what the site said, and who did what. */
export function IncidentPanel({ incident }: { incident: IncidentRecord }) {
  const { data: entries = [] } = useEntries(incident);
  const hazard = hazardOf(incident);
  const { daysLow, daysLikely, daysHigh, daysConfirmed, lossConfirmedUsd } =
    incident;
  const since = (...kinds: EntryKind[]) => {
    const first = entries.find((entry) => kinds.includes(entry.kind));
    return first
      ? `${duration(first.at.getTime() - incident.openedAt.getTime())} after opening`
      : 'not yet';
  };
  const facts: [string, string][] = [
    [
      'First estimate',
      daysLow != null && daysLikely != null && daysHigh != null
        ? `Down ${days(daysLikely)} (${dayRange(daysLow, daysHigh)})${estimated(incident)}`
        : 'None. The event does not say how bad it was.',
    ],
    // Whoever has an answer has spoken to the site.
    ['Site first contacted', since('contacted', 'confirmed')],
    [
      'Site’s answer',
      daysConfirmed != null
        ? `Down ${days(daysConfirmed)}, ${lowerFirst(lossHeadline(lossConfirmedUsd ?? 0))}`
        : 'not yet',
    ],
  ];
  if (daysConfirmed != null) facts.push(['Answer came', since('confirmed')]);

  return (
    <article className="panel-inner">
      <a className="back log-back" href={hrefTo('log')}>
        <ArrowLeft size={14} aria-hidden="true" /> All incidents
      </a>
      <header>
        <h1>{incident.siteName}</h1>
        <p className="panel-place">
          <a href={incident.hazardUrl} target="_blank" rel="noreferrer">
            {eventName(hazard)}
          </a>
          , {eventDate(hazard)}
        </p>
      </header>
      <dl className="log-facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <a
        href={hrefTo('now', null, {
          event: incident.isDrill ? incident.hazardKey : null,
          site: incident.siteCode,
        })}
      >
        Show it on the chart
      </a>
      <IncidentCard incident={incident} />
    </article>
  );
}

/** The loss for the likely days, and for the longest if that is another story. */
function estimated({ lossLikelyUsd, lossHighUsd }: IncidentRecord): string {
  if (lossLikelyUsd == null) return '';
  const most = lossHighUsd ?? lossLikelyUsd;
  const text = `, ${lowerFirst(lossHeadline(lossLikelyUsd, most))}`;
  return lossLikelyUsd <= 0 && most > 0 ? `${text}, at most ${money(most)}` : text;
}
