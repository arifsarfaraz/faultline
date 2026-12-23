import { type DaysDown, type LossCurve } from '@rayfin-app/shared';
import { useId } from 'react';

import { dayCount, days as dayWords, money } from '@/ui/format';
import { useWidth } from '@/ui/use-width';

import './outage-chart.css';

interface OutageChartProps {
  curve: LossCurve;
  /** Days on the axis. */
  span: number;
  days: number;
  onDays: (days: number) => void;
  lossUsd: number;
  estimate: DaysDown | null;
  decideByDay: number | null;
  /** Days since the event, for one that is happening now. */
  today: number | null;
  /** Someone else makes some of what is missing. */
  hasOtherMakers: boolean;
}

const HEIGHT = 176;
const TOP = 26;
const BASE = 128;
const BAR = 9;

/**
 * Profit lost against days down, on one line of days.
 *
 * The bar under it is the outage: blue while stock lasts, magenta once sales are
 * lost. Dragging its end asks "and if it stays down longer?"
 */
export function OutageChart({
  curve,
  span,
  days,
  onDays,
  lossUsd,
  estimate,
  decideByDay,
  today,
  hasOtherMakers,
}: OutageChartProps) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const id = useId();
  const x = (day: number) => (Math.min(day, span) / span) * width;
  const most = Math.max(1, curve.points.at(-1)!.lossUsd);
  const y = (usd: number) => BASE - (usd / most) * (BASE - TOP);
  const line = curve.points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.days)} ${y(p.lossUsd)}`)
    .join('');
  const cover = curve.coverDays ?? Infinity;
  const coveredTo = Math.min(cover, days);
  const step = [5, 10, 30, 60, 180, 365, 730].find((s) => span / s <= 6) ?? 730;
  const ticks = Array.from(
    { length: Math.floor(span / step) + 1 },
    (_, i) => i * step
  );
  const isRight = x(days) > width - 96;
  const hasLoss = lossUsd > 0;

  return (
    <div className="outage" ref={ref}>
      <svg width={width} height={HEIGHT} aria-hidden="true">
        {estimate && estimate.high - estimate.low > 0.5 && (
          <g>
            <rect
              x={x(estimate.low)}
              y={TOP - 12}
              width={Math.max(2, x(estimate.high) - x(estimate.low))}
              height={BASE - TOP + 12}
              className="outage-range"
            />
            <text x={x(estimate.low) + 5} y={TOP} className="outage-range-label">
              Estimate
            </text>
          </g>
        )}
        <path d={`${line}L${width} ${BASE}L0 ${BASE}Z`} className="outage-area" />
        <path d={line} className="outage-line" />
        <rect x={0} y={BASE} width={width} height={BAR} className="outage-track" />
        <rect
          x={0}
          y={BASE}
          width={x(coveredTo)}
          height={BAR}
          className="outage-covered"
        />
        {days > cover && (
          <rect
            x={x(cover) + 1.5}
            y={BASE}
            width={Math.max(0, x(days) - x(cover) - 1.5)}
            height={BAR}
            className="outage-lost"
          />
        )}
        {ticks.map((tick) => (
          <text
            key={tick}
            x={x(tick)}
            y={HEIGHT - 3}
            textAnchor={tick === 0 ? 'start' : x(tick) > width - 14 ? 'end' : 'middle'}
            className="outage-tick"
          >
            {tick === 0 ? 'Day 0' : tick}
          </text>
        ))}
        {decideByDay !== null && (
          <g transform={`translate(${x(decideByDay)} 0)`}>
            <line y1={BASE - 24} y2={BASE + BAR} className="outage-flag-pole" />
            <path d={`M0 ${BASE - 24}h9l-3 4.5 3 4.5h-9z`} className="outage-flag" />
          </g>
        )}
        {today !== null && today > 0 && today < span && (
          <g transform={`translate(${x(today)} 0)`}>
            <line y1={BASE - 8} y2={BASE + BAR + 5} className="outage-today" />
            <text y={BASE + BAR + 16} textAnchor="middle" className="outage-tick">
              today
            </text>
          </g>
        )}
        <line
          x1={x(days)}
          x2={x(days)}
          y1={y(lossUsd)}
          y2={BASE}
          className="outage-cursor"
        />
        {hasLoss && (
          <g>
            <circle cx={x(days)} cy={y(lossUsd)} r={4.5} className="outage-dot" />
            <text
              x={x(days) + (isRight ? -9 : 9)}
              y={Math.max(TOP - 8, y(lossUsd) - 5)}
              textAnchor={isRight ? 'end' : 'start'}
              className="outage-value"
            >
              {money(lossUsd)}
            </text>
          </g>
        )}
      </svg>
      <label htmlFor={id} className="sr-only">
        Days down
      </label>
      <input
        id={id}
        type="range"
        min={0}
        max={span}
        step={1}
        value={Math.round(days)}
        onChange={(event) => onDays(Number(event.target.value))}
        style={{ top: BASE + BAR / 2 }}
        aria-valuetext={`${dayWords(days)} down, ${money(lossUsd)} profit lost`}
      />
      <p className="outage-caption">
        {cover === Infinity
          ? 'Stock and other makers cover this for good.'
          : `Stock along the chain ${hasOtherMakers ? 'and other makers cover' : 'covers'} ${dayCount(cover < 10 ? cover : Math.floor(cover))} days. After that, sales are lost.`}
      </p>
    </div>
  );
}
