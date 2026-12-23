import {
  actionWindow,
  assess,
  estimateImpact,
  lossCurve,
  supplyFacts,
  type IndexedNetwork,
  type Site,
  type SupplyFact,
} from '@rayfin-app/shared';
import { ArrowLeft } from 'lucide-react';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';

import { dayZeroOf, deadlineOf, type TouchedSite } from '@/model/situation';
import {
  daysWords,
  effectOn,
  eventDate,
  eventName,
  lossHeadline,
  makesNote,
  messageToSite,
  whyUnknown,
} from '@/model/words';
import { CopyButton } from '@/ui/CopyButton';
import {
  addDays,
  date,
  dayCount,
  dayRange,
  days as dayWords,
  daysSince,
  money,
  moneyRange,
  percent,
} from '@/ui/format';
import { useNow } from '@/ui/use-now';

import { Deadline } from './Deadline';
import { IncidentCard, OpenIncident } from './IncidentCard';
import { OutageChart } from './OutageChart';
import { TraceDiagram } from './TraceDiagram';
import { WhatHelps } from './WhatHelps';

interface SitePanelProps {
  net: IndexedNetwork;
  site: Site;
  touched: TouchedSite | null;
  /** A replay of the past, practised as a drill. */
  isDrill: boolean;
  onClose: (() => void) | null;
}

/** Everything about one site: what hit it, what it costs, what to do. */
export function SitePanel({ net, site, touched, isDrill, onClose }: SitePanelProps) {
  const estimate = useMemo(
    () =>
      touched?.estimate ?? estimateImpact(net, { site: site.code, days: null }),
    [net, site, touched]
  );
  // With no estimate the line starts empty: a made-up figure would look like one.
  const start = estimate.days?.likely ?? (touched ? 0 : site.recoverDays);
  // Holds only while the starting point does. A new answer, or an event that
  // arrives after the page, must not leave an old figure standing.
  const [moved, setMoved] = useState<{ from: number; to: number } | null>(null);
  const days = moved?.from === start ? moved.to : start;
  const isMoved = days !== start;
  const setDays = (to: number) => setMoved({ from: start, to });

  const span = niceSpan(
    Math.max(
      site.recoverDays,
      estimate.days?.high ?? 0,
      Math.min(estimate.coverDays ?? 0, 365) * 1.2,
      20
    )
  );
  const curve = useMemo(() => lossCurve(net, site.code, span), [net, site, span]);
  const facts = useMemo(
    () => supplyFacts(net, site.code).filter((fact) => fact.share > 0),
    [net, site]
  );
  const outages = useMemo(() => [{ site: site.code, days }], [site, days]);
  const assessment = useMemo(() => assess(net, outages), [net, outages]);
  // Finding the last safe day takes a dozen solves, so let dragging go first.
  const settled = useDeferredValue(assessment);
  const settledOutages = useDeferredValue(outages);
  const window = useMemo(
    () => actionWindow(net, settledOutages, settled),
    [net, settledOutages, settled]
  );

  // Closed, or due back: nothing is left to decide unless someone asks.
  const isOver = touched?.state === 'handled' || touched?.isOverdue === true;
  const deadline = isOver && !isMoved ? null : deadlineOf(window);

  const isLive = touched !== null && !isDrill;
  const dayZero = touched && dayZeroOf(touched.hazard);
  const now = useNow();
  const today = daysSince(dayZero, now);
  const message = isLive && !isOver ? messageToSite(net, site, touched.hazard) : null;

  return (
    <article className="panel-inner">
      {onClose && (
        <button type="button" className="text-button back" onClick={onClose}>
          <ArrowLeft size={14} aria-hidden="true" /> All sites
        </button>
      )}
      <header>
        <h1>{site.name}</h1>
        <p className="panel-place">
          {site.place}, {site.country}. {makesNote(net, site)}
        </p>
      </header>

      {touched ? (
        <p className="panel-event">
          <a href={touched.hazard.url} target="_blank" rel="noreferrer">
            {eventName(touched.hazard)}
          </a>
          , {eventDate(touched.hazard)}. {effectOn(touched)}
        </p>
      ) : (
        <p className="panel-event">
          {isDrill
            ? 'This event did not touch it. If it stopped anyway:'
            : 'No known event is near it now. If it stopped anyway:'}
        </p>
      )}

      <Headline
        touched={isMoved ? null : touched}
        lossUsd={assessment.lostProfitUsd}
        days={days}
        canWait={deadline === null}
        onReset={isMoved ? () => setMoved(null) : null}
      />

      <OutageChart
        curve={curve}
        span={span}
        days={days}
        onDays={setDays}
        lossUsd={assessment.lostProfitUsd}
        estimate={touched?.incident?.daysConfirmed == null ? estimate.days : null}
        decideByDay={deadline?.decideByDay ?? null}
        today={isOver ? null : today}
        hasOtherMakers={facts.some((fact) => fact.others > 0)}
      />

      {deadline && (
        <Deadline window={deadline} dayZero={dayZero} today={today} />
      )}

      {touched && (
        <>
          {touched.incident && <IncidentCard incident={touched.incident} />}
          {(!touched.incident || (isDrill && touched.state === 'handled')) && (
            <OpenIncident
              hazardKey={touched.hazard.key}
              siteCode={site.code}
              isDrill={isDrill}
              isAgain={touched.incident !== null}
            />
          )}
        </>
      )}

      {message !== null && (
        <details className="panel-part message">
          <summary>Message to send the site</summary>
          <pre>{message}</pre>
          <CopyButton text={message} label="Copy message" />
        </details>
      )}

      <section className="panel-part">
        <h2>What it holds up</h2>
        <SupplyLines net={net} site={site.code} facts={facts} />
        <TraceDiagram
          net={net}
          site={site.code}
          assessment={days > 0 ? assessment : null}
        />
      </section>

      <WhatHelps
        net={net}
        outages={settledOutages}
        assessment={settled}
        isPast={touched !== null}
      />
    </article>
  );
}

/** What it comes to, in one line, and what that rests on. */
function Headline({
  touched,
  lossUsd,
  days,
  canWait,
  onReset,
}: {
  /** Null while someone tries out other days. */
  touched: TouchedSite | null;
  lossUsd: number;
  days: number;
  /** Acting early makes no difference. */
  canWait: boolean;
  onReset: (() => void) | null;
}) {
  const atBest = lossUsd > 0 && !canWait ? 'at best, ' : '';
  let title = lossHeadline(lossUsd);
  let detail: ReactNode = `${atBest}if it stays down ${dayWords(days)}. `;

  if (touched) {
    const { estimate, incident, hazard, state, isOverdue } = touched;
    const answer = incident?.daysConfirmed ?? null;
    const loss = estimate.lossUsd;
    if (state === 'handled') {
      title = 'Closed';
      detail = estimate.days
        ? `Down ${daysWords(touched)}${answer === null ? ' by the estimate' : ''}.`
        : null;
    } else if (!estimate.days || !loss) {
      title = 'No estimate yet';
      detail = `${whyUnknown(touched)} Ask the site how long it will be down, or drag the bar to see what each day would cost.`;
    } else if (isOverdue) {
      title = 'It should be back by now';
      const end = date(addDays(hazard.startedAt, estimate.days.high));
      detail =
        answer === null
          ? `The estimate was ${daysWords(touched)}, and that ended on ${end}. Ask the site how it is.`
          : `The site said ${dayWords(answer)}, and that ended on ${end}. Ask again, and close the incident if it is running.`;
    } else if (answer !== null) {
      detail = `${atBest}down ${daysWords(touched)}.`;
    } else {
      const { low, likely, high } = estimate.days;
      const range = moneyRange(loss.low, loss.high);
      title = lossHeadline(loss.likely, loss.high);
      detail =
        loss.likely > 0 ? (
          <>
            {atBest}if it is down the likely {dayWords(likely)}.
            {range && ` ${range} for ${dayRange(low, high)}.`}
          </>
        ) : (
          <>
            {likely > 0
              ? `Likely down ${dayWords(likely)}, `
              : 'Probably still running, '}
            by the estimate {dayRange(low, high)}.{' '}
            {loss.high > 0
              ? `At the long end it costs ${money(loss.high)}.`
              : 'Stock and other makers cover all of that.'}
          </>
        );
    }
  }
  return (
    <div className="headline">
      <p
        className={
          title.endsWith('lost profit') ? 'headline-number is-loss' : 'headline-number'
        }
      >
        {title}
      </p>
      {(detail || onReset) && (
        <p>
          {detail}
          {onReset && (
            <button type="button" className="text-button" onClick={onReset}>
              Reset
            </button>
          )}
        </p>
      )}
    </div>
  );
}

/** Plain facts about how hard each item would be to replace. */
function SupplyLines({
  net,
  site,
  facts,
}: {
  net: IndexedNetwork;
  site: string;
  facts: readonly SupplyFact[];
}) {
  const rest = (item: string) => {
    const makers = (net.makers.get(item) ?? []).filter((m) => m.site !== site);
    return makers.length === 1
      ? net.site.get(makers[0].site)!.name
      : `The other ${makers.length} makers`;
  };
  return (
    <ul className="facts">
      {facts.slice(0, 4).map(({ item, share, others, stockDays }) => (
        <li key={item.code}>
          <b>{item.name}</b>:{' '}
          {share >= 0.995
            ? 'the only maker'
            : `${percent(share)} of supply. ${rest(item.code)} can stretch to ${percent(Math.min(1, others))}`}
          . {dayCount(stockDays)} days in stock.
        </li>
      ))}
    </ul>
  );
}

/** A round number of days that leaves a little room at the end. */
function niceSpan(days: number): number {
  const step = days > 120 ? 30 : days > 40 ? 10 : 5;
  return Math.ceil((days * 1.04) / step) * step;
}
