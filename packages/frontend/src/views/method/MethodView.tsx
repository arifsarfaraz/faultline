import {
  ASSUMED_RECOVER_DAYS,
  DAMAGE_STEPS,
  damageShare,
  trackRecord,
} from '@rayfin-app/shared';
import { useMemo, type ReactNode } from 'react';

import { useNetwork } from '@/backend/queries';
import { shakingWords } from '@/model/words';
import { days, percent } from '@/ui/format';

import { TrackChart } from './TrackChart';

import './method.css';

const TIME_TO_RECOVER = 'http://hdl.handle.net/1721.1/101782';
const INTENSITY = 'https://doi.org/10.1007/s10950-012-9278-7';
const NAKA_2011 =
  'https://www.renesas.com/en/document/rep/annual-report-2011?language=en';

/** How a hazard becomes a number, and how far to trust that number. */
export function MethodView() {
  const net = useNetwork();
  const record = useMemo(() => trackRecord(), []);
  const example = net.network.sites.find((s) => s.code === 'KMJ');
  const steps = DAMAGE_STEPS.filter((step) => step.share > 0);
  return (
    <main className="page">
      <div className="page-inner method">
        <header>
          <h1>Method</h1>
          <p className="lead">
            How an earthquake becomes a dollar figure, how far to trust that
            figure, and what it leaves out.
          </p>
        </header>

        <Part title="The events are real, the company is not">
          <p>
            The bike maker, its {net.network.sites.length} sites, its parts and
            its prices are made up, so nobody’s real weak points are on show.
          </p>
          <p>
            Earthquakes come from the{' '}
            <Out to="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php">
              US Geological Survey
            </Out>
            . Storms, floods and volcanoes come from the{' '}
            <Out to="https://www.gdacs.org">
              Global Disaster Alert and Coordination System, GDACS
            </Out>
            , of the United Nations and the European Commission. Both publish
            within minutes and the first records can still change, so each event
            links to its source.
          </p>
          <p>
            The feeds are read when someone opens the app, at most every 10
            minutes. When one does not answer, its last good data stays and the
            header says so.
          </p>
        </Part>

        <Part title="How hard the ground shook">
          <p>
            Shaking at each site follows from the magnitude, the depth and the
            distance, by the equation of{' '}
            <Out to={INTENSITY}>Allen, Wald and Worden (2012)</Out>. It holds for
            magnitudes 5.0 to 7.9 within 300 km. A larger earthquake tears
            hundreds of kilometres of fault, so the app only lists the sites near
            it and gives no number. The equation was made for shallow
            earthquakes. Deep ones, where one plate dives under another, can
            shake the ground differently.
          </p>
          <p>
            Set against the{' '}
            <Out to="https://earthquake.usgs.gov/data/shakemap/">
              maps USGS published
            </Out>{' '}
            for real earthquakes, at 16 pairs of site and event, the result was
            typically 0.4 of an intensity step off and never more than 1.
          </p>
          <p>
            For storms and floods the records outline where the wind or water was
            and, while a storm is live, where it is forecast to go. They do not
            say what was damaged, so the app gives no number and asks you to call
            the site.
          </p>
        </Part>

        <Part title="How long a site is down">
          <p>
            Every site has a rebuild time: the days from a complete stop to full
            output. The shaking decides how much of it to expect. These shares
            are a judgement, not a standard. Between two of them the share is
            read off a straight line, and the days are rounded to whole ones.
          </p>
          <ul className="method-steps">
            {steps.map(({ mmi, share }) => (
              <li key={mmi}>
                <span>{shakingWords(mmi)}</span>
                <span className="method-bar" aria-hidden="true">
                  <i style={{ width: percent(share) }} />
                </span>
                <b className="number">{percent(share)}</b>
              </li>
            ))}
          </ul>
          <p>
            {example &&
              `${example.name} takes ${days(example.recoverDays)} to rebuild. At intensity VIII it would be down about ${days(example.recoverDays * damageShare(8))}. `}
            The range around it comes from the spread of the equation, one
            standard deviation either way.
          </p>
          <p>
            When several events reach one site, the one that keeps it down
            longest counts. An answer from the site replaces the estimate, and
            covers weaker aftershocks up to that moment.
          </p>
        </Part>

        <section className="method-wide">
          <h2>
            Of {record.outages.length} real factory stops, {record.agree} agree
            with the estimated range
          </h2>
          <p className="method-text">
            The likely figure is typically {record.typicalFactor.toFixed(1)} times
            too long or too short. So treat it as a reason to call, and enter
            what the site tells you: everything after that uses the answer.
          </p>
          <TrackChart outages={record.outages} />
          <p className="quiet method-text">
            Each name links to its source. A stop agrees when its days and the
            estimated range meet; where a source is not exact, its days are a
            range too. Every plant gets the same rebuild time of{' '}
            {ASSUMED_RECOVER_DAYS} days, because none publishes its own. The days
            run to full production, which companies measure in different ways. The
            magnitude 9.1 earthquake of March 2011 is missing because the equation
            does not reach that far. Renesas needed{' '}
            <Out to={NAKA_2011}>until September</Out> to bring its Naka plant back.
          </p>
        </section>

        <Part title="What it costs">
          <p>
            The app looks for the plan that loses the least: which bikes to build
            from the parts that are left. That is a linear programme, after the{' '}
            <Out to={TIME_TO_RECOVER}>
              time-to-recover model of Simchi-Levi and others (2015)
            </Out>
            , built with and used at Ford.
          </p>
          <dl className="method-model">
            <div>
              <dt>Find</dt>
              <dd>the bikes to build that earn the most profit</dd>
            </div>
            <div>
              <dt>while</dt>
              <dd>parts used so far ≤ parts in stock + parts made so far</dd>
            </div>
            <div>
              <dt />
              <dd>parts made a week ≤ the most its working makers can make</dd>
            </div>
            <div>
              <dt />
              <dd>bikes built a week ≤ the most the working plants can build</dd>
            </div>
            <div>
              <dt />
              <dd>bikes sold ≤ bikes ordered</dd>
            </div>
          </dl>
          <p>
            Lost profit is what a normal period earns minus what that plan earns.
            Sites come back on different days, so the period is cut at each
            return and parts can be used only once they exist. It assumes the best
            decisions from the first day, which makes the result the smallest loss
            possible for that many days down.
          </p>
          <p>
            On 5,000 random networks the app gave the same answers as{' '}
            <Out to="https://highs.dev">HiGHS</Out>, an independent solver.
          </p>
        </Part>

        <Part title="Why there is a day to decide by">
          <p>
            While shelves still look full, scarce parts go into whichever bike was
            ordered next. The app works out the loss when you start saving them on
            a given day, and finds the last day on which that adds no more than
            half a percent of what waiting would cost. Waiting means that every
            order is filled as usual until stock runs out.
          </p>
        </Part>

        <Part title="What is left out">
          <ul className="method-list">
            <li>Goods on their way between sites. With them, stock lasts longer.</li>
            <li>
              Where stock lies. All stock of a part counts as one, wherever it is.
            </li>
            <li>
              Repairs, faster freight, penalties, and customers who do not come
              back.
            </li>
            <li>Closed ports and roads, and power cuts.</li>
            <li>
              The time between events. Sites hit on different days count as if they
              stopped on the same day.
            </li>
          </ul>
        </Part>

        <Part title="What is kept, and who can change it">
          <ul className="method-list">
            <li>
              Incidents change only through the server, which checks each step and
              writes it to the log. The app has no way to edit or delete a log
              entry.
            </li>
            <li>
              You choose the name shown there. The log also keeps which account
              made each entry.
            </li>
            <li>What you save in What if is private to you.</li>
          </ul>
        </Part>

        <section className="method-wide">
          <h2>How it is built</h2>
          <p className="method-text">
            It is one app in a Microsoft Fabric workspace, with a SQL database and
            server functions of its own. People sign in with their work account.
          </p>
          <ol className="built">
            <li>
              <strong>Two public feeds</strong>
              Earthquakes of magnitude 4.5 or more, and storms, floods and
              volcanoes.
            </li>
            <li>
              <strong>Server functions</strong>
              Read each feed once for everybody, check every record, and store what
              changed.
            </li>
            <li>
              <strong>SQL tables</strong>
              The network, the events, the incidents with their log, and what
              people saved.
            </li>
            <li>
              <strong>These pages</strong>
              Read the tables and work out the cost here, so a slider answers at
              once.
            </li>
          </ol>
          <p className="method-text">
            Opening or changing an incident goes back through the server functions.
            They work out the cost again with the same code as these pages, so no
            dollar figure in the log comes from a browser.
          </p>
        </section>

        <Part title="Also used">
          <p>
            Coastlines from{' '}
            <Out to="https://www.naturalearthdata.com">Natural Earth</Out>. The
            chart shows no borders, because it is about distance to a hazard.
          </p>
        </Part>
      </div>
    </main>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="method-part">
      <h2>{title}</h2>
      <div className="method-text">{children}</div>
    </section>
  );
}

function Out({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={to} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}
