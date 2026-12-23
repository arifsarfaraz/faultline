import type { HazardKind } from '@rayfin-app/shared';
import type { ReactNode } from 'react';

import type { Tone } from '@/chart/Chart';

const TONES: { tone: Tone; text: string }[] = [
  { tone: 'exposed', text: 'Sales at risk' },
  { tone: 'covered', text: 'Covered by stock' },
  { tone: 'unknown', text: 'Ask the site' },
];

/** Explains only the marks that are on the chart now. */
export function ChartKey({
  tones,
  kinds,
  hasFlows,
}: {
  tones: ReadonlySet<Tone>;
  kinds: ReadonlySet<HazardKind>;
  hasFlows: boolean;
}) {
  const hasOthers = [...kinds].some((kind) => kind !== 'quake');
  return (
    <div className="chart-key">
      <Mark text="Supplier">
        <circle cx="7" cy="7" r="4.6" className="site-shape" />
      </Mark>
      <Mark text="Assembly plant">
        <rect x="2.5" y="2.5" width="9" height="9" className="site-shape" />
      </Mark>
      {TONES.filter(({ tone }) => tones.has(tone)).map(({ tone, text }) => (
        <Mark key={tone} text={text}>
          <g className={`site is-${tone}`}>
            <circle cx="7" cy="7" r="4.8" className="site-shape" />
          </g>
        </Mark>
      ))}
      {hasFlows && (
        <Mark text="Who waits for its parts">
          <path d="M1 11Q5 2 13 4" className="flow" />
        </Mark>
      )}
      {kinds.has('quake') && (
        <Mark text="Earthquake">
          <circle cx="7" cy="7" r="5" className="quake-dot" />
        </Mark>
      )}
      {hasOthers && (
        <Mark text="Storm, flood or volcano">
          <path d="M1 7h12M7 1v12" className="event-centre" />
        </Mark>
      )}
      <p>Sample e-bike maker, not a real company</p>
    </div>
  );
}

function Mark({ text, children }: { text: string; children: ReactNode }) {
  return (
    <span>
      <svg width="14" height="14" aria-hidden="true">
        {children}
      </svg>
      {text}
    </span>
  );
}
