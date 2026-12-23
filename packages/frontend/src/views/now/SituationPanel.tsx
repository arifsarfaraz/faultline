import {
  distanceKm,
  lostProfit,
  type IndexedNetwork,
  type Replay,
  type Site,
} from '@rayfin-app/shared';
import { useMemo, type ReactNode } from 'react';

import { hrefTo } from '@/app/router';
import { useRefresh } from '@/backend/queries';
import {
  dayZeroOf,
  type KnownHazard,
  type Situation,
  type TouchedSite,
} from '@/model/situation';
import {
  daysWords,
  eventDate,
  eventName,
  lossHeadline,
  shakingWords,
  whyUnknown,
} from '@/model/words';
import {
  ago,
  days,
  daysSince,
  km,
  listOf,
  money,
  moneyRange,
  plural,
} from '@/ui/format';
import { useNow } from '@/ui/use-now';
import { LostBikes } from '@/views/parts/LostBikes';

import { Deadline } from './Deadline';
import { WhatHelps } from './WhatHelps';

interface SituationPanelProps {
  net: IndexedNetwork;
  situation: Situation;
  replay: Replay | null;
  hazards: readonly KnownHazard[];
  state: 'reading' | 'failed' | 'ready';
  /** Something could not be read, as the warnings above the panel say. */
  hasGaps: boolean;
  onSelect: (site: string) => void;
}

/** The whole picture: what is at risk, or how close it came. */
export function SituationPanel(props: SituationPanelProps) {
  const { situation, state, replay } = props;
  if (!replay && state === 'reading') {
    return (
      <div className="panel-inner">
        <h1>Reading the live feeds</h1>
      </div>
    );
  }
  if (!replay && state === 'failed') {
    return (
      <div className="panel-inner">
        <h1>The events could not be read</h1>
        <p className="panel-event">
          Check your connection. The app tries again by itself. Replays still work.
        </p>
      </div>
    );
  }
  const isOpen = situation.touched.some((t) => t.state !== 'handled');
  return isOpen || replay ? <Touched {...props} /> : <Calm {...props} />;
}

function Touched({ net, situation, replay, onSelect }: SituationPanelProps) {
  const { touched, together, outages, assessment, deadline } = situation;
  const now = useNow();
  const open = touched.filter((t) => t.state !== 'handled');
  const asking = open.filter((t) => t.state === 'unknown' && !t.isOverdue);
  const scored = open.filter((t) => t.state === 'exposed' || t.state === 'covered');
  const loss = together?.likely ?? 0;
  const sum = scored.reduce((n, t) => n + t.estimate.lossUsd!.likely, 0);
  const range = together && moneyRange(together.low, together.high);
  const who =
    scored.length === open.length
      ? scored.length === 1
        ? 'the site'
        : `all ${scored.length} sites`
      : scored.length === 1
        ? 'the one site that has an estimate'
        : `the ${scored.length} sites that have an estimate`;

  const dayZero = deadline && dayZeroOf(scored[0].hazard);

  return (
    <div className="panel-inner">
      <header>
        <h1>
          {replay ? eventName(replay) : `${plural(open.length, 'site')} touched`}
        </h1>
        {replay && (
          <p className="panel-place">
            {eventDate(replay)}, run against today’s network.{' '}
            <a href={replay.url} target="_blank" rel="noreferrer">
              Event record
            </a>
          </p>
        )}
      </header>

      {together && (
        <div className="headline">
          <p className={loss > 0 ? 'headline-number is-loss' : 'headline-number'}>
            {lossHeadline(loss, together.high)}
          </p>
          <p>
            {deadline ? 'at best, with ' : 'with '}
            {who} down as long as expected.{range && ` ${range}.`}
          </p>
        </div>
      )}
      {asking.length > 0 && (
        <p className="panel-event">
          {plural(asking.length, 'site')} without an estimate.{' '}
          {[...new Set(asking.map(whyUnknown))].join(' ')} Ask{' '}
          {asking.length === 1 ? 'it' : 'them'} how long the stop will last.
        </p>
      )}
      {deadline && (
        <Deadline
          window={deadline}
          dayZero={dayZero}
          today={daysSince(dayZero, now)}
        />
      )}

      <TouchedList touched={touched} onSelect={onSelect} />
      {scored.length > 1 && Math.abs(loss - sum) > sum * 0.01 && (
        <p className="quiet">
          {loss < sum
            ? 'Together they cost less than the lines add up to, because the same bikes wait for more than one of them.'
            : 'Together they cost more than the lines add up to, because each would have covered for the other.'}
        </p>
      )}
      {replay && touched.every((t) => !t.incident) && (
        <p className="quiet">Open a site to practise the response as a drill.</p>
      )}

      {assessment && (
        <>
          <LostBikes net={net} assessment={assessment} />
          <WhatHelps net={net} outages={outages} assessment={assessment} isPast />
        </>
      )}
    </div>
  );
}

function TouchedList({
  touched,
  onSelect,
}: {
  touched: readonly TouchedSite[];
  onSelect: (site: string) => void;
}) {
  const me = useRefresh().data?.me.profileId;
  return (
    <ul className="touched">
      {touched.map((t) => {
        const { site, state, impact, estimate, incident, isOverdue } = t;
        const isMine = me !== undefined && me === incident?.ownerProfileId?.toLowerCase();
        return (
          <li key={site.code}>
            <button type="button" onClick={() => onSelect(site.code)}>
              <span className={`mark is-${state}`} aria-hidden="true" />
              <strong>{site.name}</strong>
              <b className="number">{figureOf(t)}</b>
              <span className="touched-note">
                {impact.shaking && `Shaking ${shakingWords(impact.shaking.mmi)}. `}
                {impact.band ? `${impact.band} km/h winds. ` : null}
                {isOverdue && 'It should be back by now. '}
                {state === 'covered' && estimate.lossUsd!.high > 0 && 'Likely covered. '}
                {estimate.days && `Down ${daysWords(t)}.`}
                {incident && state !== 'handled'
                  ? isMine
                    ? ' You are on it.'
                    : ` ${incident.ownerName ?? 'Someone'} is on it.`
                  : null}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function figureOf({ state, estimate }: TouchedSite): string {
  switch (state) {
    case 'exposed':
      return money(estimate.lossUsd!.likely);
    case 'covered':
      return estimate.lossUsd!.high > 0
        ? `up to ${money(estimate.lossUsd!.high)}`
        : 'Covered';
    case 'unknown':
      return 'Ask the site';
    case 'handled':
      return 'Closed';
  }
}

/** Nothing to do. What came closest, and what this page is for. */
function Calm({ net, situation, hazards, hasGaps, onSelect }: SituationPanelProps) {
  const now = useNow();
  const { sites } = net.network;
  const { touched } = situation;
  const quakes = hazards.filter((h) => h.kind === 'quake');
  // Below this nobody at the site would have noticed.
  const calls = situation.closestCalls
    .filter((call) => Math.round(call.mmi) >= 2)
    .slice(0, 4);
  const strongest = quakes.reduce<KnownHazard | null>(
    (top, h) => (top && top.magnitude! >= h.magnitude! ? top : h),
    null
  );
  const isListed =
    calls.some((call) => call.hazardKey === strongest?.key) ||
    touched.some((t) => t.hazard === strongest);
  const others = hazards
    .filter((h) => h.kind !== 'quake')
    .map((hazard) => ({ hazard, ...nearest(sites, hazard) }))
    .sort((a, b) => a.distance - b.distance);
  return (
    <div className="panel-inner">
      <header>
        <h1>
          {touched.length > 0
            ? 'Every touched site is dealt with'
            : hasGaps || quakes.length === 0
              ? 'No known event has touched your sites'
              : 'Nothing has touched your sites'}
        </h1>
      </header>
      {touched.length > 0 ? (
        <TouchedList touched={touched} onSelect={onSelect} />
      ) : (
        <p className="panel-event">
          {quakes.length > 0
            ? `${plural(quakes.length, 'earthquake')} of magnitude 4.5 or more in the last 7 days. None reached your ${sites.length} sites.`
            : 'No earthquake data has been read yet.'}
        </p>
      )}
      <section className="panel-part">
        <h2>Replay a real earthquake or typhoon</h2>
        <p>
          When an event hits a supplier, this page says what it will cost, the
          last day to decide, and who is handling it.
        </p>
        <a
          className="button is-primary"
          href={hrefTo('now', null, { event: 'usgs:us20005iis' })}
        >
          Replay Kumamoto, 2016
        </a>
      </section>
      {strongest && !isListed && (
        <section className="panel-part">
          <h2>Strongest this week</h2>
          <ul className="calls">
            <Event hazard={strongest}>
              {ago(strongest.startedAt, now)}, {away(nearest(sites, strongest))}
            </Event>
          </ul>
        </section>
      )}
      {calls.length > 0 && (
        <section className="panel-part">
          <h2>{calls.length > 1 ? 'Closest calls' : 'Closest call'}</h2>
          <ul className="calls">
            {calls.map((call) => (
              <li key={call.site}>
                <strong>{net.site.get(call.site)!.name}</strong>
                <span>
                  {eventName(hazards.find((h) => h.key === call.hazardKey)!)},{' '}
                  {km(call.distanceKm)} away. Shaking there:{' '}
                  {shakingWords(call.mmi)}.
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {others.length > 0 && (
        <section className="panel-part">
          <h2>{listOf(kindsOf(others.map((o) => o.hazard)))} now</h2>
          <ul className="calls">
            {others.slice(0, 4).map(({ hazard, ...near }) => (
              <Event key={hazard.key} hazard={hazard}>
                {away(near)}
              </Event>
            ))}
          </ul>
        </section>
      )}
      <WouldHurt net={net} onSelect={onSelect} />
    </div>
  );
}

function Event({ hazard, children }: { hazard: KnownHazard; children: ReactNode }) {
  return (
    <li>
      <strong>
        <a href={hazard.url} target="_blank" rel="noreferrer">
          {eventName(hazard)}
        </a>
      </strong>
      <span>{children}</span>
    </li>
  );
}

/** The three sites whose loss would cost most. A reason to look while it is quiet. */
function WouldHurt({
  net,
  onSelect,
}: {
  net: IndexedNetwork;
  onSelect: (site: string) => void;
}) {
  const worst = useMemo(
    () =>
      net.network.sites
        .map((site) => ({
          site,
          loss: lostProfit(net, [{ site: site.code, days: site.recoverDays }]),
        }))
        .sort((a, b) => b.loss - a.loss)
        .slice(0, 3),
    [net]
  );
  return (
    <section className="panel-part">
      <h2>Where it would hurt most</h2>
      <ul className="touched">
        {worst.map(({ site, loss }) => (
          <li key={site.code}>
            <button type="button" onClick={() => onSelect(site.code)}>
              <span className="mark" aria-hidden="true" />
              <strong>{site.name}</strong>
              <b className="number">{money(loss)}</b>
              <span className="touched-note">
                Lost profit over a full rebuild of {days(site.recoverDays)}.
              </span>
            </button>
          </li>
        ))}
      </ul>
      <a href={hrefTo('weak-points')}>All weak points</a>
    </section>
  );
}

function kindsOf(hazards: readonly KnownHazard[]): string[] {
  const names = { quake: '', cyclone: 'storms', flood: 'floods', volcano: 'volcanoes' };
  const found = [...new Set(hazards.map((h) => names[h.kind]))].sort().reverse();
  return found.map((name, i) =>
    i === 0 ? name.charAt(0).toUpperCase() + name.slice(1) : name
  );
}

function nearest(sites: readonly Site[], { lon, lat }: KnownHazard) {
  return sites
    .map((site) => ({ site, distance: distanceKm([site.lon, site.lat], [lon, lat]) }))
    .reduce((a, b) => (b.distance < a.distance ? b : a));
}

function away({ site, distance }: { site: Site; distance: number }): string {
  return `${km(distance)} from the nearest site, ${site.name}.`;
}
