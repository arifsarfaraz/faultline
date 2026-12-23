import type { Window } from '@rayfin-app/shared';

import { addDays, date, money } from '@/ui/format';

interface DeadlineProps {
  window: Window;
  /** When the clock started, if that is known. */
  dayZero: string | null;
  /** Days since then. */
  today: number | null;
}

/** Until when waiting costs nothing, and what it costs after that. */
export function Deadline({ window, dayZero, today }: DeadlineProps) {
  const day = Math.floor(window.decideByDay);
  const when = dayZero ? ` (${date(addDays(dayZero, day))})` : '';
  const isLate = today !== null && today >= day + 1;
  return (
    <p className="panel-decide">
      <Flag />
      <strong>
        {isLate
          ? `Decide now. Day ${day}${when} has passed.`
          : `Decide by day ${day}${when}.`}
      </strong>{' '}
      Save scarce parts for the bikes that earn most from them. If every order is
      filled as usual until stock runs out, the loss is {money(window.waitUsd)}{' '}
      instead of {money(window.actNowUsd)}.
    </p>
  );
}

/** The same flag as on the line of days. */
function Flag() {
  return (
    <svg width="13" height="15" className="flag" aria-hidden="true">
      <path d="M2 1h10l-3 4 3 4H3.5v5.5H2z" />
    </svg>
  );
}
