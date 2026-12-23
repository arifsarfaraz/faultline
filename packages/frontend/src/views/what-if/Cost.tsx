import { deadlineOf } from '@/model/situation';
import type { WhatIfResult } from '@/model/what-if';
import { lossHeadline } from '@/model/words';
import { dayCount, money, moneyRange } from '@/ui/format';

/** What it comes to, and how much of that the preparations take away. */
export function Cost({
  result: { atStakeUsd, after, range, window },
  isPrepared,
}: {
  result: WhatIfResult;
  isPrepared: boolean;
}) {
  const left = after.lostProfitUsd;
  const saved = atStakeUsd - left;
  const cover = after.coverDays;
  const deadline = deadlineOf(window);
  const between = range && moneyRange(range.low, range.high);
  return (
    <section className="cost" aria-live="polite">
      <p className={left > 0 ? 'headline-number is-loss' : 'headline-number'}>
        {lossHeadline(left, range?.high)}
      </p>
      {isPrepared && atStakeUsd > 0 && (
        <>
          <div className="cost-bar" aria-hidden="true">
            {left > 0 && <i style={{ width: `${(left / atStakeUsd) * 100}%` }} />}
          </div>
          <p>
            It was {money(atStakeUsd)}.{' '}
            {saved > 0
              ? `What you prepared saves ${money(saved)}.`
              : 'What you prepared changes nothing here.'}
          </p>
        </>
      )}
      {between && (
        <p>{between}, depending on how badly the sites are damaged.</p>
      )}
      {left > 0 && cover !== null && (
        <p>
          Every order can be filled for the first{' '}
          {dayCount(cover < 10 ? cover : Math.floor(cover))} days.
          {deadline &&
            ` The figure is at best: decide by day ${Math.floor(deadline.decideByDay)} which bikes get the scarce parts, or it grows to ${money(deadline.waitUsd)}.`}
        </p>
      )}
    </section>
  );
}
