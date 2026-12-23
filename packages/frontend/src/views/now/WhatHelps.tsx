import {
  whatHelps,
  type Assessment,
  type IndexedNetwork,
  type Outage,
} from '@rayfin-app/shared';
import { useMemo } from 'react';

import { hrefTo } from '@/app/router';
import { planFor } from '@/model/what-if';
import { optionWords } from '@/model/words';
import { money } from '@/ui/format';

/** The few changes that would save the most, tried one at a time. */
export function WhatHelps({
  net,
  outages,
  assessment,
  isPast,
}: {
  net: IndexedNetwork;
  outages: readonly Outage[];
  assessment: Assessment;
  /** It has happened, so most of this is for the next time. */
  isPast: boolean;
}) {
  const options = useMemo(
    () => whatHelps(net, outages, { base: assessment, limit: 4 }),
    [net, outages, assessment]
  );
  if (options.length === 0) return null;
  const most = Math.max(assessment.lostProfitUsd, options[0].savedUsd);
  return (
    <section className="panel-part">
      <h2>{isPast ? 'What would have helped most' : 'What would help most'}</h2>
      <ol className="helps">
        {options.map((option) => {
          const [subject, change] = optionWords(net, option);
          return (
            <li key={`${option.kind}-${option.target}`}>
              <span>
                <strong>{subject}</strong>: {change}
              </span>
              <span className="helps-bar" aria-hidden="true">
                <i style={{ width: `${(option.savedUsd / most) * 100}%` }} />
              </span>
              <b className="number">saves {money(option.savedUsd)}</b>
              {option.yearlyCostUsd !== null && (
                <em>costs about {money(option.yearlyCostUsd)} a year to hold</em>
              )}
            </li>
          );
        })}
      </ol>
      <a href={hrefTo('what-if', null, planFor(outages))}>
        Combine them in What if
      </a>
    </section>
  );
}
