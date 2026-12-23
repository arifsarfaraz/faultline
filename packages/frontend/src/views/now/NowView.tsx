import { findReplay, type Hazard, type LonLat } from '@rayfin-app/shared';
import { useMemo } from 'react';

import { go, hrefTo, useRoute } from '@/app/router';
import { useHazards, useIncidents, useNetwork, useRefresh } from '@/backend/queries';
import { Chart, type EventOnChart, type QuakeDot } from '@/chart/Chart';
import { siteMarks } from '@/chart/site-marks';
import { boxAround } from '@/chart/view';
import { readSituation, supplyFlow, type KnownHazard } from '@/model/situation';
import { eventName, eventNote, feedGaps, touchedNote } from '@/model/words';
import { ago, listOf } from '@/ui/format';
import { useNow } from '@/ui/use-now';

import { ChartKey } from './ChartKey';
import { ReplayStrip } from './ReplayStrip';
import { SitePanel } from './SitePanel';
import { SituationPanel } from './SituationPanel';

import './now.css';

const HOUR = 3_600_000;
const WEEK = 7 * 24 * HOUR;

export function NowView() {
  const { params } = useRoute();
  const net = useNetwork();
  const events = useHazards();
  const log = useIncidents();
  const check = useRefresh();
  const { hazards: live } = events;
  const { incidents } = log;
  const wantedEvent = params.get('event');
  const replay = findReplay(wantedEvent ?? '');

  const hazards: readonly KnownHazard[] = useMemo(
    () => (replay ? [replay] : live),
    [replay, live]
  );
  const relevant = useMemo(
    () =>
      incidents.filter((incident) =>
        replay
          ? incident.isDrill && incident.hazardKey === replay.key
          : !incident.isDrill
      ),
    [incidents, replay]
  );
  const now = useNow();
  // Outages end by the day, so there is no need to work it out every minute.
  const hour = replay ? null : Math.floor(now / HOUR) * HOUR;
  const situation = useMemo(
    () => readSituation(net, hazards, relevant, hour),
    [net, hazards, relevant, hour]
  );
  const touchedBySite = useMemo(
    () => new Map(situation.touched.map((t) => [t.site.code, t])),
    [situation]
  );

  const wanted = net.site.get(params.get('site') ?? '');
  // With one site touched there is nothing to choose from, so go straight to it.
  // Once it is closed there is nothing left to do there, except in a drill.
  const [first, second] = situation.touched;
  const only =
    first && !second && (replay || first.state !== 'handled') ? first.site : null;
  const site = wanted ?? only;
  const touched = site ? (touchedBySite.get(site.code) ?? null) : null;
  const event = replay?.key;

  const select = (code: string) => go(hrefTo('now', null, { event, site: code }));
  const close = () => go(hrefTo('now', null, { event }));

  const marks = useMemo(
    () =>
      siteMarks(net, ({ code }) => {
        const hit = touchedBySite.get(code);
        return hit ? { tone: hit.state, note: touchedNote(hit) } : null;
      }),
    [net, touchedBySite]
  );
  const tones = useMemo(() => new Set(marks.map((m) => m.tone)), [marks]);
  const flows = useMemo(
    () => (site ? supplyFlow(net, site.code) : []),
    [net, site]
  );
  const drawn: EventOnChart[] = useMemo(() => {
    // Each once: whatever touches a site, and every storm, flood and volcano.
    const each = new Map<string, KnownHazard>();
    for (const { hazard } of situation.touched) each.set(hazard.key, hazard);
    for (const hazard of hazards) {
      if (replay || hazard.kind !== 'quake') each.set(hazard.key, hazard);
    }
    return [...each.values()].map((hazard) => ({
      hazard,
      title: eventName(hazard),
      note: eventNote(hazard),
    }));
  }, [replay, hazards, situation]);
  const dots = useMemo(
    () => (replay ? [] : recentQuakes(live, now)),
    [replay, live, now]
  );
  const kinds = useMemo(
    () =>
      new Set([
        ...drawn.map((e) => e.hazard.kind),
        ...(dots.length > 0 ? (['quake'] as const) : []),
      ]),
    [drawn, dots]
  );
  const focus = useMemo(() => {
    const at = ({ lon, lat }: { lon: number; lat: number }): LonLat => [lon, lat];
    if (!replay) return boxAround(net.network.sites.map(at), 1)!;
    // The event, the sites it touches, and who in the region waits for them.
    const hit = readSituation(net, [replay], []).touched.map((t) => t.site);
    const waiting = hit.flatMap((from) =>
      supplyFlow(net, from.code)
        .filter((flow) => flow.step === 1)
        .map((flow) => net.site.get(flow.to)!)
        .filter((to) => Math.abs(to.lon - from.lon) < 40)
    );
    return boxAround([replay, ...hit, ...waiting].map(at), 3)!;
  }, [net, replay]);

  const state = events.isLoadingError
    ? // What was read before stays when reading it again fails.
      'failed'
    : events.isPending || log.isPending
      ? 'reading'
      : 'ready';
  const silent = check.isError
    ? ['The feeds could not be checked, so a new event would be missing here.']
    : feedGaps(check.data?.feeds ?? []);
  // What this page may lack. While there is any, it never says all is clear.
  const gaps = [
    ...(state === 'ready' && !replay ? silent : []),
    log.isLoadingError
      ? 'Incidents could not be read, so any that are open are missing here. The app tries again by itself.'
      : null,
    situation.unread.length > 0
      ? `The area of ${listOf(situation.unread.map((h) => h.title))} could not be read, so a site inside it would be missing here.`
      : null,
  ].filter((text) => text !== null);
  const warnings =
    wantedEvent && !replay
      ? [
          'The link names an event this app does not know. Here is the live picture instead.',
          ...gaps,
        ]
      : gaps;

  return (
    <main className="workspace">
      <div className="workspace-chart">
        <Chart
          label="Chart of your sites and current hazards"
          sites={marks}
          selected={site?.code ?? null}
          onSelect={select}
          dots={dots}
          events={drawn}
          flows={flows}
          focus={focus}
        >
          <ChartKey tones={tones} kinds={kinds} hasFlows={flows.length > 0} />
        </Chart>
        <ReplayStrip active={event ?? null} hazards={live} />
      </div>
      <aside className="panel" aria-label="Details">
        {warnings.length > 0 && (
          <ul className="warnings" role="status">
            {warnings.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        )}
        {site ? (
          <SitePanel
            key={`${site.code} ${event}`}
            net={net}
            site={site}
            touched={touched}
            isDrill={replay !== null}
            onClose={site === only && !wanted ? null : close}
          />
        ) : (
          <SituationPanel
            net={net}
            situation={situation}
            replay={replay}
            hazards={hazards}
            state={state}
            hasGaps={gaps.length > 0}
            onSelect={select}
          />
        )}
      </aside>
    </main>
  );
}

function recentQuakes(hazards: readonly Hazard[], now: number): QuakeDot[] {
  return hazards.flatMap((hazard) => {
    if (hazard.kind !== 'quake' || hazard.magnitude === null) return [];
    const age = now - new Date(hazard.startedAt).getTime();
    return {
      key: hazard.key,
      lon: hazard.lon,
      lat: hazard.lat,
      magnitude: hazard.magnitude,
      freshness: Math.min(1, Math.max(0, 1 - age / WEEK)),
      title: eventName(hazard),
      note: `${ago(hazard.startedAt, now)}, ${Math.round(hazard.depthKm ?? 10)} km deep`,
    };
  });
}
