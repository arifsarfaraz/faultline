import { useMemo, useState } from 'react';

import { go, hrefTo } from '@/app/router';
import { placeLabels } from '@/chart/labels';
import type { WeakPoint } from '@/model/weak-points';
import { money } from '@/ui/format';
import { useWidth } from '@/ui/use-width';

const HEIGHT = 380;
const PLOT = { top: 34, right: 22, bottom: 50, left: 52 };

/** Money spent against money at risk, one mark for each supplier. */
export function SpendChart({ points }: { points: readonly WeakPoint[] }) {
  const [ref, width] = useWidth<HTMLDivElement>(900);
  const [shown, setShown] = useState<WeakPoint | null>(null);

  const xs = ticks(Math.max(...points.map((p) => p.spendUsd)), width < 560 ? 3 : 6);
  const ys = ticks(Math.max(...points.map((p) => p.lossUsd)), 5);
  const inner = {
    width: width - PLOT.left - PLOT.right,
    height: HEIGHT - PLOT.top - PLOT.bottom,
  };
  const x = (usd: number) => (usd / xs.at(-1)!) * inner.width;
  const y = (usd: number) => inner.height - (usd / ys.at(-1)!) * inner.height;

  // Named: the ones that matter for either reason.
  const named = useMemo(() => {
    const bySpend = [...points].sort((a, b) => b.spendUsd - a.spendUsd);
    return new Set([...points.slice(0, 7), ...bySpend.slice(0, 4)]);
  }, [points]);
  const labels = placeLabels(
    points
      .filter((p) => named.has(p))
      .map((p) => ({
        code: p.site.code,
        text: p.site.name,
        x: x(p.spendUsd),
        y: y(p.lossUsd),
        need: 'free',
      })),
    points.map((p) => ({ x: x(p.spendUsd), y: y(p.lossUsd) })),
    inner,
    // The line at zero, and the figures under it.
    [[0, inner.height - 1, inner.width, HEIGHT]]
  );

  return (
    <div className="spend" ref={ref}>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label="Yearly spend against lost profit for each supplier. The table below has the same figures."
      >
        <text x={0} y={14} className="spend-title">
          Profit lost if it stops
        </text>
        <text x={width - PLOT.right} y={HEIGHT - 4} textAnchor="end" className="spend-title">
          Spent with it each year
        </text>
        <g transform={`translate(${PLOT.left} ${PLOT.top})`}>
          {ys.map((usd) => (
            <g key={usd} transform={`translate(0 ${y(usd)})`}>
              <line
                x2={inner.width}
                className={usd === 0 ? 'spend-axis' : 'spend-grid'}
              />
              <text x={-10} y={4} textAnchor="end">
                {money(usd).replace('.0M', 'M')}
              </text>
            </g>
          ))}
          {xs.map((usd) => (
            <text key={usd} x={x(usd)} y={inner.height + 21} textAnchor="middle">
              {money(usd).replace('.0M', 'M')}
            </text>
          ))}
          {[...points].reverse().map((point) => {
            const { site, spendUsd, lossUsd } = point;
            return (
              <g
                key={site.code}
                transform={`translate(${x(spendUsd)} ${y(lossUsd)})`}
                className={lossUsd > 0 ? 'spend-dot is-exposed' : 'spend-dot'}
                onPointerEnter={() => setShown(point)}
                onPointerLeave={() => setShown(null)}
                onClick={() => go(hrefTo('now', null, { site: site.code }))}
              >
                <circle r={13} className="spend-target" />
                <circle r={shown === point ? 7.5 : 5.5} />
              </g>
            );
          })}
          {labels.map((label) => (
            <text
              key={label.code}
              x={label.x}
              y={label.y}
              textAnchor={label.anchor}
              className="spend-label"
            >
              {label.text}
            </text>
          ))}
        </g>
      </svg>
      {shown && (
        <div
          className="chart-tip"
          style={{
            left: Math.min(PLOT.left + x(shown.spendUsd) + 14, width - 236),
            top: Math.min(PLOT.top + y(shown.lossUsd) + 12, HEIGHT - 66),
          }}
        >
          <strong>{shown.site.name}</strong>
          <span>
            {money(shown.spendUsd)} a year.{' '}
            {shown.lossUsd > 0
              ? `${money(shown.lossUsd)} lost if it stops.`
              : 'No sales lost if it stops.'}
          </span>
        </div>
      )}
    </div>
  );
}

/** Round numbers from zero to just past the largest value. */
function ticks(most: number, count: number): number[] {
  const rough = Math.max(1, most) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].find((n) => n * power >= rough)! * power;
  return Array.from({ length: Math.ceil(most / step) + 1 }, (_, i) => i * step);
}
