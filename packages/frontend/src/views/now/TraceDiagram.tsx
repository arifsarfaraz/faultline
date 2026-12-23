import {
  traceFrom,
  type Assessment,
  type IndexedNetwork,
} from '@rayfin-app/shared';
import { useMemo } from 'react';

import { percent } from '@/ui/format';
import { useWidth } from '@/ui/use-width';

import './trace.css';

const ROW = 44;
const BOX = 36;
const GAP = 12;
/** Average width of a letter in the boxes, and the room around the text. */
const LETTER = 6.3;
const AROUND = 14;
const SHARE = 36;
/** Smaller than this and the names are hard to read. */
const SMALLEST = 0.82;

/** The way from what a site makes, through the parts, to the bikes. */
export function TraceDiagram({
  net,
  site,
  assessment,
}: {
  net: IndexedNetwork;
  site: string;
  /** Null while there is no outage to speak of. */
  assessment: Assessment | null;
}) {
  const [ref, available] = useWidth<HTMLDivElement>();
  const { layers, links } = useMemo(() => traceFrom(net, [site]), [net, site]);
  const lostShare = useMemo(
    () =>
      new Map(
        (assessment?.products ?? []).map((p) => [
          p.item,
          p.plannedUnits > 0 ? p.lostUnits / p.plannedUnits : 0,
        ])
      ),
    [assessment]
  );

  const { spot, width, height } = useMemo(() => {
    const needs = layers.map((layer) =>
      Math.max(
        ...layer.map(
          (code) =>
            longestLine(net.item.get(code)!.name) * LETTER +
            AROUND +
            (lostShare.has(code) ? SHARE : 0)
        )
      )
    );
    const least = needs.reduce((a, b) => a + b, 0) + GAP * (layers.length - 1);
    const spare = Math.max(0, available - least) / layers.length;
    const height = Math.max(...layers.map((layer) => layer.length)) * ROW;
    const spot = new Map<string, { x: number; y: number; width: number }>();
    let x = 0;
    layers.forEach((layer, column) => {
      const top = (height - layer.length * ROW) / 2;
      const width = needs[column] + spare;
      layer.forEach((code, row) =>
        spot.set(code, { x, y: top + row * ROW + ROW / 2, width })
      );
      x += width + GAP;
    });
    return { spot, height, width: Math.max(available, least) };
  }, [net, layers, lostShare, available]);

  // A part matters when it leads to a bike that loses sales.
  const hit = useMemo(() => {
    const reaches = new Set<string>();
    for (const code of [...layers].reverse().flat()) {
      const isLost = (lostShare.get(code) ?? 0) > 0.0005;
      if (isLost || links.some((l) => l.from === code && reaches.has(l.to))) {
        reaches.add(code);
      }
    }
    return reaches;
  }, [layers, links, lostShare]);

  const scale = Math.max(SMALLEST, Math.min(1, available / width));

  const names = (layer: string[]) =>
    layer.map((code) => net.item.get(code)!.name).join(', ');
  return (
    <div
      ref={ref}
      className="trace"
      role="img"
      aria-label={`${names(layers[0])} from this site ends up in ${names(layers.at(-1)!)}.`}
    >
      <div
        style={{ width, height, scale, marginBottom: height * (scale - 1) }}
      >
        <svg width={width} height={height}>
          {links.map(({ from, to }) => {
            const a = spot.get(from)!;
            const b = spot.get(to)!;
            const x = a.x + a.width;
            const bend = Math.max(9, (b.x - x) / 2);
            return (
              <path
                key={`${from}>${to}`}
                d={`M${x} ${a.y}C${x + bend} ${a.y} ${b.x - bend} ${b.y} ${b.x} ${b.y}`}
                className={hit.has(to) ? 'trace-link is-hit' : 'trace-link'}
              />
            );
          })}
        </svg>
        {[...spot].map(([code, { x, y, width }]) => {
          const share = lostShare.get(code);
          return (
            <span
              key={code}
              className={hit.has(code) ? 'trace-item is-hit' : 'trace-item'}
              style={{ left: x, top: y - BOX / 2, width, height: BOX }}
            >
              {net.item.get(code)!.name}
              {share !== undefined && (
                <b>{share > 0.0005 ? `−${percent(share)}` : 'safe'}</b>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Letters in the longer line when a name is split over two lines as evenly as it can be. */
function longestLine(name: string): number {
  const words = name.split(' ');
  return Math.min(
    ...words.map((_, i) =>
      Math.max(
        words.slice(0, i + 1).join(' ').length,
        words.slice(i + 1).join(' ').length
      )
    )
  );
}
