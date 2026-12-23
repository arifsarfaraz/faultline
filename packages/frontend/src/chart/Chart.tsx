import type { Hazard, LonLat, SiteKind } from '@rayfin-app/shared';
import { Minus, Plus, Maximize } from 'lucide-react';
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';

import { useTheme } from '@/hooks/theme.context';
import type { Flow } from '@/model/situation';

import { EventMark } from './EventMark';
import { Frame } from './Frame';
import { placeLabels, type Need } from './labels';
import { paintChart } from './paint';
import { useChartView } from './use-chart-view';
import {
  MARGIN,
  toLonLat,
  toScreen,
  zoomButtons,
  type Box,
  type Size,
  type View,
} from './view';

import './chart.css';

export type Tone = 'idle' | 'covered' | 'exposed' | 'unknown' | 'handled';

export interface SiteMark {
  code: string;
  name: string;
  place: string;
  kind: SiteKind;
  lon: number;
  lat: number;
  tone: Tone;
  /** One line about its state, for the tooltip and screen readers. */
  note: string;
}

export interface QuakeDot {
  key: string;
  lon: number;
  lat: number;
  magnitude: number;
  /** 1 just now, 0 a week ago. */
  freshness: number;
  title: string;
  note: string;
}

export interface EventOnChart {
  hazard: Hazard;
  title: string;
  note: string;
}

interface ChartProps {
  sites: readonly SiteMark[];
  selected: string | null;
  onSelect: (code: string) => void;
  /** Drawn as small marks. */
  dots?: readonly QuakeDot[];
  /** Drawn in full. */
  events?: readonly EventOnChart[];
  flows?: readonly Flow[];
  focus: Box;
  padding?: number;
  /** Someone clicked the chart itself. `scale` is in pixels to a degree. */
  onPlace?: (at: LonLat, scale: number) => void;
  label: string;
  children?: ReactNode;
}

/** Open water only: names nobody disputes, for orientation. */
const WATERS: { name: string; at: LonLat; size: number }[] = [
  { name: 'Indian Ocean', at: [78, -3.5], size: 19 },
  { name: 'Arabian Sea', at: [64, 14.5], size: 15 },
  { name: 'Bay of Bengal', at: [88.6, 13.6], size: 13 },
  { name: 'Philippine Sea', at: [132.5, 18], size: 15 },
  { name: 'Pacific Ocean', at: [150, 27], size: 19 },
  { name: 'Mediterranean Sea', at: [18.5, 34.6], size: 11 },
  { name: 'Atlantic Ocean', at: [-19, 33], size: 17 },
];

/** Radius of the area around a site that answers to the pointer. */
const TARGET = 13;

interface Tip {
  at: LonLat;
  title: string;
  note: string;
}

export function Chart({
  sites,
  selected,
  onSelect,
  dots = [],
  events = [],
  flows = [],
  focus,
  padding = 44,
  onPlace,
  label,
  children,
}: ChartProps) {
  const { isDark } = useTheme();
  const { frame, size, view, zoomBy, reset } = useChartView(focus, padding);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [tip, setTip] = useState<Tip | null>(null);

  useLayoutEffect(() => {
    if (canvas.current && view && size) {
      paintChart(canvas.current, view, size, isDark);
    }
  }, [view, size, isDark]);

  const receivers = useMemo(() => new Set(flows.map((f) => f.to)), [flows]);

  const place = (event: MouseEvent<HTMLDivElement>) => {
    if (!onPlace || !view) return;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    onPlace(toLonLat(view, event.clientX - left, event.clientY - top), view.k);
  };

  const showTip = (at: LonLat, title: string, note: string) =>
    setTip({ at, title, note });
  const hideTip = () => setTip(null);

  return (
    <section className="chart" aria-label={label}>
      <div
        ref={frame}
        className={onPlace ? 'chart-plot is-placing' : 'chart-plot'}
        style={{
          top: MARGIN.top,
          right: MARGIN.right,
          bottom: MARGIN.bottom,
          left: MARGIN.left,
        }}
        onClick={place}
      >
        <canvas ref={canvas} aria-hidden="true" />
        {view && size && (
          <svg className="chart-marks" width={size.width} height={size.height}>
            <Waters view={view} frame={size} />
            {events.map(({ hazard, title, note }) => (
              <EventMark
                key={hazard.key}
                hazard={hazard}
                view={view}
                onShow={() => showTip([hazard.lon, hazard.lat], title, note)}
                onHide={hideTip}
              />
            ))}
            {dots.map((dot) => {
              const [cx, cy] = toScreen(view, [dot.lon, dot.lat]);
              return (
                <circle
                  key={dot.key}
                  cx={cx}
                  cy={cy}
                  r={2 + Math.max(0, dot.magnitude - 4.5) * 3}
                  className="quake-dot"
                  style={{ opacity: 0.35 + dot.freshness * 0.65 }}
                  onPointerEnter={() =>
                    showTip([dot.lon, dot.lat], dot.title, dot.note)
                  }
                  onPointerLeave={hideTip}
                />
              );
            })}
            <Flows
              flows={flows}
              // They tell what the site they leave is worth, so they match it.
              tone={sites.find((s) => s.code === selected)?.tone ?? 'idle'}
              sites={sites}
              view={view}
            />
            <Sites
              sites={sites}
              receivers={receivers}
              selected={selected}
              hovered={tip?.title ?? null}
              view={view}
              size={size}
              onSelect={onSelect}
              onShow={(site) => showTip([site.lon, site.lat], site.name, site.note)}
              onHide={hideTip}
            />
          </svg>
        )}
        {tip && view && size && (
          <TipBox
            at={toScreen(view, tip.at)}
            size={size}
            title={tip.title}
            // A site can change under the pointer, when a click stops it.
            note={sites.find((s) => s.name === tip.title)?.note ?? tip.note}
          />
        )}
      </div>
      {view && size && (
        <svg className="chart-border" width="100%" height="100%">
          <g transform={`translate(${MARGIN.left} ${MARGIN.top})`}>
            <Frame view={view} size={size} />
          </g>
        </svg>
      )}
      <div className="chart-zoom">
        <button type="button" onClick={() => zoomBy(1.7)} aria-label="Zoom in">
          <Plus size={16} />
        </button>
        <button type="button" onClick={() => zoomBy(1 / 1.7)} aria-label="Zoom out">
          <Minus size={16} />
        </button>
        <button type="button" onClick={reset} aria-label="Reset the view">
          <Maximize size={14} />
        </button>
      </div>
      {children}
    </section>
  );
}

function TipBox({
  at: [x, y],
  size,
  title,
  note,
}: {
  at: readonly [number, number];
  size: Size;
  title: string;
  note: string;
}) {
  return (
    <div
      className="chart-tip"
      role="presentation"
      style={{
        left: Math.min(x + 14, size.width - 250),
        top: y > size.height - 80 ? y - 66 : y + 14,
      }}
    >
      <strong>{title}</strong>
      <span>{note}</span>
    </div>
  );
}

function Waters({ view, frame }: { view: View; frame: Size }) {
  if (view.k > 34) return null;
  // Half a name at the edge, or two in one place, looks like a mistake.
  const shown: { name: string; size: number; x: number; y: number; half: number }[] = [];
  for (const { name, at, size } of WATERS) {
    const [x, y] = toScreen(view, at);
    const half = name.length * size * 0.34;
    const isClear =
      x > half &&
      x < frame.width - half &&
      shown.every((o) => Math.abs(o.x - x) > o.half + half || Math.abs(o.y - y) > 20);
    if (isClear) shown.push({ name, size, x, y, half });
  }
  return (
    <g className="waters" aria-hidden="true">
      {shown.map(({ name, size, x, y }) => (
        <text key={name} x={x} y={y} fontSize={size} textAnchor="middle">
          {name}
        </text>
      ))}
    </g>
  );
}

function Flows({
  flows,
  tone,
  sites,
  view,
}: {
  flows: readonly Flow[];
  tone: Tone;
  sites: readonly SiteMark[];
  view: View;
}) {
  const at = useMemo(
    () => new Map(sites.map((s) => [s.code, [s.lon, s.lat] as const])),
    [sites]
  );
  return (
    <g className={`flows is-${tone}`} aria-hidden="true">
      {flows.map(({ from, to, step }) => {
        const start = at.get(from);
        const end = at.get(to);
        if (!start || !end) return null;
        const [x1, y1] = toScreen(view, start);
        const [x2, y2] = toScreen(view, end);
        const length = Math.hypot(x2 - x1, y2 - y1);
        if (length < 6) return null;
        const bow = Math.min(90, length * 0.16) * (x2 > x1 ? 1 : -1);
        const cx = (x1 + x2) / 2 + ((y2 - y1) / length) * bow;
        const cy = (y1 + y2) / 2 - ((x2 - x1) / length) * bow;
        return (
          <path
            key={`${from}>${to}`}
            d={`M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}`}
            className="flow"
            style={{ opacity: [0.95, 0.42, 0.24][step - 1] ?? 0.18 }}
          />
        );
      })}
    </g>
  );
}

function Sites({
  sites,
  receivers,
  selected,
  hovered,
  view,
  size,
  onSelect,
  onShow,
  onHide,
}: {
  sites: readonly SiteMark[];
  /** Sites a flow leads to. Named when there is room. */
  receivers: ReadonlySet<string>;
  selected: string | null;
  hovered: string | null;
  view: View;
  size: { width: number; height: number };
  onSelect: (code: string) => void;
  onShow: (site: SiteMark) => void;
  onHide: () => void;
}) {
  const showAll = view.k > 24;
  const needOf = ({ code, name, tone }: SiteMark): Need | null => {
    if (code === selected) return 'always';
    // The tooltip says it already.
    if (name === hovered) return null;
    if (tone !== 'idle' && tone !== 'handled') return 'over-marks';
    return showAll || receivers.has(code) ? 'free' : null;
  };
  // The important ones last, so they are never underneath.
  const rank = { idle: 0, handled: 1, covered: 2, unknown: 3, exposed: 4 };
  const ordered = [...sites].sort(
    (a, b) =>
      Number(a.code === selected) - Number(b.code === selected) ||
      rank[a.tone] - rank[b.tone]
  );
  // Where there is no room for every name, the important ones get theirs.
  const spots = [...ordered].reverse().map((site) => {
    const [x, y] = toScreen(view, [site.lon, site.lat]);
    return { site, x, y };
  });
  const labels = placeLabels(
    spots.flatMap(({ site, x, y }) => {
      const need = needOf(site);
      if (need === null) return [];
      return [{ code: site.code, text: site.name, x, y, need }];
    }),
    spots,
    size,
    [zoomButtons(size)]
  );
  /** Marks can lie on top of each other. The nearest to the pointer counts. */
  const aimedAt = (event: MouseEvent<SVGGElement>, own: SiteMark): SiteMark => {
    const { left, top } =
      event.currentTarget.ownerSVGElement!.getBoundingClientRect();
    let best = own;
    let bestAway = TARGET;
    for (const site of sites) {
      const [x, y] = toScreen(view, [site.lon, site.lat]);
      const away = Math.hypot(event.clientX - left - x, event.clientY - top - y);
      if (away < bestAway) [best, bestAway] = [site, away];
    }
    return best;
  };
  const press = (code: string) => (event: KeyboardEvent) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(code);
  };
  return (
    <>
      {ordered.map((site) => {
        const [x, y] = toScreen(view, [site.lon, site.lat]);
        const isSelected = site.code === selected;
        return (
          <g
            key={site.code}
            role="button"
            tabIndex={0}
            aria-pressed={isSelected}
            aria-label={`${site.name}. ${site.note}`}
            className={`site is-${site.tone}`}
            transform={`translate(${x} ${y})`}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(aimedAt(event, site).code);
            }}
            onKeyDown={press(site.code)}
            onPointerMove={(event) => {
              const aimed = aimedAt(event, site);
              if (aimed.name !== hovered) onShow(aimed);
            }}
            onPointerLeave={onHide}
            onFocus={() => onShow(site)}
            onBlur={onHide}
          >
            <circle r={TARGET} className="site-target" />
            {isSelected && <circle r={11} className="site-ring" />}
            {site.kind === 'plant' ? (
              <rect x={-5} y={-5} width={10} height={10} className="site-shape" />
            ) : (
              <circle r={5} className="site-shape" />
            )}
            {site.tone === 'unknown' && (
              <text y={3.6} textAnchor="middle" className="site-ask">
                ?
              </text>
            )}
          </g>
        );
      })}
      <g className="site-labels" aria-hidden="true">
        {labels.map(({ code, text, x, y, anchor }) => (
          <text key={code} x={x} y={y} textAnchor={anchor}>
            {text}
          </text>
        ))}
      </g>
    </>
  );
}
