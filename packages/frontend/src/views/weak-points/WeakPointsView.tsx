import { OPTION, whatHelps } from '@rayfin-app/shared';
import { useMemo } from 'react';

import { hrefTo } from '@/app/router';
import { useNetwork } from '@/backend/queries';
import { weakPoints } from '@/model/weak-points';
import { percent, plural } from '@/ui/format';

import { SpendChart } from './SpendChart';
import { WeakTable } from './WeakTable';

import './weak-points.css';

const PAPER = 'http://hdl.handle.net/1721.1/101782';

export function WeakPointsView() {
  const net = useNetwork();
  const points = useMemo(() => weakPoints(net), [net]);
  const fixes = useMemo(
    () =>
      new Map(
        points.map(({ site, outage }) => [
          site.code,
          whatHelps(net, [outage], { limit: 1 })[0] ?? null,
        ])
      ),
    [net, points]
  );

  // Our own plants are not bought from, so spend says nothing about them.
  const suppliers = points.filter((p) => p.site.kind === 'supplier');
  const spend = (list: typeof points) => list.reduce((n, p) => n + p.spendUsd, 0);
  const share = spend(suppliers.slice(0, 3)) / Math.max(1, spend(suppliers));
  const harmless = points.filter((p) => p.lossUsd <= 0).length;

  return (
    <main className="page">
      <div className="page-inner weak">
        <header>
          <h1>Weak points</h1>
          <p className="lead">
            What it would cost if each site stopped for as long as it takes to
            rebuild, even with every scarce part going to the bikes that earn
            most. {points.length - harmless} of {plural(points.length, 'site')}{' '}
            would cost you sales. The other {harmless} would not.
          </p>
        </header>
        <section>
          <h2>
            The three suppliers that would hurt most get {percent(share)} of the
            money
          </h2>
          <p className="weak-note">
            What you spend with a supplier does not tell you what losing it would
            cost. Ford{' '}
            <a href={PAPER} target="_blank" rel="noreferrer">
              found the same
            </a>{' '}
            across its own suppliers.
          </p>
          <SpendChart points={suppliers} />
        </section>
        <section>
          <h2>Every site, costliest first</h2>
          <p className="weak-note">
            The best fix is the one change that saves the most:{' '}
            {OPTION.stockDays} more days of a part in stock, another maker for{' '}
            {percent(OPTION.backupShare)} of normal use from day{' '}
            {OPTION.backupFromDay}, or the site back {OPTION.recoverDays} days
            sooner. Open one to build on it in{' '}
            <a href={hrefTo('what-if')}>What if</a>.
          </p>
          <WeakTable net={net} points={points} fixes={fixes} />
        </section>
      </div>
    </main>
  );
}
