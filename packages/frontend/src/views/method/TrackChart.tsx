import type { TrackedOutage } from '@rayfin-app/shared';

import { dayRange } from '@/ui/format';

const TICKS = [0, 30, 60, 90, 120];
/** Days across the chart, with a little room after the longest stop. */
const SPAN = 135;

/** What the app would have said, and what happened, one line for each stop. */
export function TrackChart({ outages }: { outages: readonly TrackedOutage[] }) {
  const at = (days: number) => `${(Math.min(days, SPAN) / SPAN) * 100}%`;
  return (
    <>
      <p className="track-key" aria-hidden="true">
        <span>
          <i className="is-range" /> Estimated range, with the likely figure
        </span>
        <span>
          <i className="is-real" /> What happened
        </span>
        <span>
          <i className="is-real is-outside" /> What happened, outside the range
        </span>
      </p>
      <table className="table track">
        <thead>
          <tr>
            <th scope="col">Plant</th>
            <th scope="col">Earthquake</th>
            <th scope="col">
              <span className="sr-only">Compared</span>
              <span className="track-axis" aria-hidden="true">
                {TICKS.map((days) => (
                  <span key={days} style={{ left: at(days) }}>
                    {days === 120 ? '120 days' : days}
                  </span>
                ))}
              </span>
            </th>
            <th scope="col" className="is-money">
              Estimate
            </th>
            <th scope="col" className="is-money">
              Real
            </th>
          </tr>
        </thead>
        <tbody>
          {outages.map((outage) => {
            const { who, where, event, magnitude, estimate, actual, url } = outage;
            return (
              <tr key={`${who} ${where} ${event}`}>
                <th scope="row">
                  <a href={url} target="_blank" rel="noreferrer">
                    {who}
                  </a>
                  , {where}
                </th>
                <td className="track-event">
                  M{magnitude.toFixed(1)} {event}
                </td>
                <td className="track-cell" aria-hidden="true">
                  <span className="track-plot">
                    {TICKS.map((days) => (
                      <i key={days} className="track-line" style={{ left: at(days) }} />
                    ))}
                    <i
                      className="track-range"
                      style={{
                        left: at(estimate.low),
                        width: at(estimate.high - estimate.low),
                      }}
                    />
                    <i className="track-likely" style={{ left: at(estimate.likely) }} />
                    <i
                      className={outage.agrees ? 'track-real' : 'track-real is-outside'}
                      style={{ left: at(actual.low), width: at(actual.high - actual.low) }}
                    />
                  </span>
                </td>
                <td className="track-number">{dayRange(estimate.low, estimate.high)}</td>
                <td className="track-number is-money">
                  {dayRange(actual.low, actual.high)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
