import { findReplay, type IndexedNetwork } from '@rayfin-app/shared';

import { EMPTY, type WhatIf } from '@/model/what-if';

import { SitePicker } from './SitePicker';

const kumamoto = findReplay('usgs:us20005iis')!;

const STARTERS: { title: string; note: string; state: WhatIf }[] = [
  {
    title: 'A magnitude 7.3 earthquake under Hsinchu',
    note: 'Sensors, frames, wheels and forks all come from close by.',
    state: {
      ...EMPTY,
      quake: { lon: 121, lat: 24.6, magnitude: 7.3, depthKm: 15 },
    },
  },
  {
    title: 'The Kumamoto chip plant stops for 90 days',
    note: 'One small part, and every bike needs it.',
    state: { ...EMPTY, stops: { KMJ: 90 } },
  },
  {
    title: 'Both assembly plants close for three weeks',
    note: 'Haiphong and Águeda at the same time.',
    state: { ...EMPTY, stops: { HPH: 21, AGD: 21 } },
  },
  {
    title: 'Kumamoto 2016 again, but prepared',
    note: 'A second chip maker and two more weeks of chips.',
    state: {
      ...EMPTY,
      quake: {
        lon: kumamoto.lon,
        lat: kumamoto.lat,
        magnitude: kumamoto.magnitude!,
        depthKm: kumamoto.depthKm!,
      },
      second: ['CHIP'],
      stock: { CHIP: 14 },
    },
  },
];

/** What to do on an empty chart, and a few places to start from. */
export function Starters({
  net,
  onOpen,
  onStop,
}: {
  net: IndexedNetwork;
  onOpen: (state: WhatIf) => void;
  onStop: (site: string) => void;
}) {
  return (
    <>
      <p>
        Click anywhere on the chart to place an earthquake. Click a site to stop
        it, or{' '}
        <SitePicker
          net={net}
          label="Stop a site"
          prompt="choose it by name"
          onPick={onStop}
        />
      </p>
      <p>
        The cost appears here straight away, with what would bring it down.
      </p>
      <section className="panel-part">
        <h2>Or start from one of these</h2>
        <ul className="starters">
          {STARTERS.map(({ title, note, state }) => (
            <li key={title}>
              <button type="button" onClick={() => onOpen(state)}>
                <strong>{title}</strong>
                <span>{note}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
