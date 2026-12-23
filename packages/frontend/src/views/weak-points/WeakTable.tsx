import type { IndexedNetwork, Option } from '@rayfin-app/shared';

import { hrefTo } from '@/app/router';
import type { WeakPoint } from '@/model/weak-points';
import { EMPTY, toParams, withOption } from '@/model/what-if';
import { makesNote, optionWords } from '@/model/words';
import { days as dayWords, money } from '@/ui/format';

interface WeakTableProps {
  net: IndexedNetwork;
  points: readonly WeakPoint[];
  fixes: ReadonlyMap<string, Option | null>;
}

export function WeakTable({ net, points, fixes }: WeakTableProps) {
  const longest = Math.max(...points.map((p) => p.outage.days));
  return (
    <table className="table weak-table">
      <thead>
        <tr>
          <th scope="col">Site</th>
          <th scope="col">Days covered, out of days down</th>
          <th scope="col" className="is-money">
            Lost profit
          </th>
          <th scope="col" className="is-money">
            Spent a year
          </th>
          <th scope="col">Best single fix</th>
        </tr>
      </thead>
      <tbody>
        {points.map((point) => {
          const { site, outage, lossUsd, spendUsd } = point;
          const fix = fixes.get(site.code) ?? null;
          return (
            <tr key={site.code}>
              <th scope="row">
                <a href={hrefTo('now', null, { site: site.code })}>{site.name}</a>
                <span>{makesNote(net, site)}</span>
              </th>
              <td className="weak-days">
                <DayBar point={point} longest={longest} />
              </td>
              <td className="is-money">
                {lossUsd > 0 ? money(lossUsd) : 'none'}
              </td>
              {site.kind === 'supplier' ? (
                <td className="weak-spend is-money">{money(spendUsd)}</td>
              ) : (
                <td className="weak-spend is-own is-money">own plant</td>
              )}
              <td className="weak-fix">
                {fix && (
                  <Fix
                    words={optionWords(net, fix, true)}
                    gain={`Saves ${money(fix.savedUsd)}${
                      fix.yearlyCostUsd
                        ? `, costs about ${money(fix.yearlyCostUsd)} a year`
                        : ''
                    }`}
                    href={hrefTo(
                      'what-if',
                      null,
                      toParams(
                        withOption(
                          { ...EMPTY, stops: { [site.code]: outage.days } },
                          fix
                        )
                      )
                    )}
                  />
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Blue while stock and other makers last, magenta once sales are lost. */
function DayBar({ point, longest }: { point: WeakPoint; longest: number }) {
  const down = point.outage.days;
  const covered = Math.min(down, Math.floor(point.coverDays ?? Infinity));
  const width = (days: number) => `${(days / longest) * 100}%`;
  return (
    <>
      <span className="weak-bar" aria-hidden="true">
        <i className="is-covered" style={{ width: width(covered) }} />
        {covered < down && (
          <i className="is-lost" style={{ width: width(down - covered) }} />
        )}
      </span>
      <span className="number">
        {covered < down ? `${covered} of ${dayWords(down)}` : `all ${dayWords(down)}`}
      </span>
    </>
  );
}

function Fix({
  words: [subject, change],
  gain,
  href,
}: {
  words: [string, string];
  gain: string;
  href: string;
}) {
  return (
    <>
      <a href={href}>
        {subject}: {change}
      </a>
      <span>{gain}</span>
    </>
  );
}
