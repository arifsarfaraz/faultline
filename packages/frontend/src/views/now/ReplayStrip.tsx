import { allReplays, type Hazard, type Replay } from '@rayfin-app/shared';
import { useMemo } from 'react';

import { hrefTo } from '@/app/router';
import { useNow } from '@/ui/use-now';

import './strip.css';

const HEIGHT = 46;
const MIDDLE = HEIGHT / 2;

/**
 * Real events on one long trace, as a seismograph would have drawn them, with
 * the last seven days running live at the end.
 */
export function ReplayStrip({
  active,
  hazards,
}: {
  active: string | null;
  hazards: readonly Hazard[];
}) {
  return (
    <nav className="strip" aria-label="Replays of real events">
      <ol>
        {allReplays().map((replay) => (
          <li key={replay.key}>
            <a
              href={hrefTo('now', null, { event: replay.key })}
              aria-current={replay.key === active ? 'true' : undefined}
            >
              <svg viewBox={`0 0 120 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
                <path d={traceOf(replay)} />
              </svg>
              <strong>{shortName(replay)}</strong>
              <span>
                {replay.day.slice(0, 4)}
                {replay.kind === 'quake'
                  ? `, M${replay.magnitude!.toFixed(1)}`
                  : ', storm'}
              </span>
            </a>
          </li>
        ))}
        <li className="strip-live">
          <a href={hrefTo('now')} aria-current={active === null ? 'true' : undefined}>
            <LiveTrace hazards={hazards} />
            <strong>Live</strong>
            <span>Last 7 days</span>
          </a>
        </li>
      </ol>
    </nav>
  );
}

/** `Kumamoto`, `Samos`, `Yagi`. The rest is in the panel. */
function shortName({ name }: Replay): string {
  return name.replace(/^Typhoon /, '').split(/,| and /)[0];
}

/** Every recent earthquake as a spike at its time, as tall as its magnitude. */
function LiveTrace({ hazards }: { hazards: readonly Hazard[] }) {
  const now = useNow();
  const path = useMemo(() => {
    const week = 7 * 86_400_000;
    const spikes = hazards
      .filter((h) => h.kind === 'quake' && h.magnitude !== null)
      .map((h) => ({
        x: 236 * (1 - (now - new Date(h.startedAt).getTime()) / week) + 2,
        size: swing(h.magnitude!),
      }))
      .filter((s) => s.x > 0)
      .sort((a, b) => a.x - b.x);
    return (
      `M0 ${MIDDLE}` +
      spikes
        .map(
          ({ x, size }) =>
            `L${(x - 0.8).toFixed(1)} ${MIDDLE}L${x.toFixed(1)} ${(MIDDLE - size).toFixed(1)}L${(x + 0.8).toFixed(1)} ${(MIDDLE + size * 0.8).toFixed(1)}L${(x + 1.6).toFixed(1)} ${MIDDLE}`
        )
        .join('') +
      `L240 ${MIDDLE}`
    );
  }, [hazards, now]);
  return (
    <svg viewBox={`0 0 240 ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

/** Pen swing for a magnitude. Not to scale: a true one would leave the page. */
function swing(magnitude: number): number {
  return Math.min(MIDDLE - 1, 2 + (magnitude - 4.5) * 6);
}

function traceOf({ kind, magnitude, key }: Replay): string {
  const points: string[] = [`M0 ${MIDDLE}`];
  // The same event always gets the same trace.
  let state = [...key].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);
  const next = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  for (let x = 1; x <= 120; x++) {
    let y = (next() - 0.5) * 1.2;
    if (kind === 'quake') {
      // A small first wave, the large second one, then a long fading tail.
      const first = x > 30 ? Math.exp(-(x - 30) / 9) * 0.28 : 0;
      const second = x > 44 ? Math.exp(-(x - 44) / 17) : 0;
      const beat = x % 2 === 0 ? 1 : -1;
      y += beat * (first + second) * swing(magnitude ?? 5) * (0.55 + next() * 0.45);
    } else {
      // A storm builds and passes over hours, as a swell.
      const rise = Math.exp(-(((x - 62) / 26) ** 2));
      y += Math.sin(x / 2.3) * rise * 13;
    }
    points.push(`L${x} ${(MIDDLE + y).toFixed(1)}`);
  }
  return points.join('');
}
