import { INTENSITY_RANGE, type IndexedNetwork } from '@rayfin-app/shared';
import { X } from 'lucide-react';
import { useId, useState } from 'react';

import {
  LIMITS,
  nearestSite,
  withValue,
  type DownSite,
  type Quake,
  type WhatIf,
} from '@/model/what-if';
import { shakingWords } from '@/model/words';
import { dayRange, km } from '@/ui/format';

import { SitePicker } from './SitePicker';

interface CausesProps {
  net: IndexedNetwork;
  state: WhatIf;
  down: readonly DownSite[];
  /** Loss of each site on its own. */
  alone: ReadonlyMap<string, number>;
  onChange: (next: WhatIf) => void;
  /** Shows a site that is already down on the chart. */
  onPick: (site: string) => void;
  onStop: (site: string) => void;
}

/** What happened: the earthquake, and how long each site is down. */
export function Causes({
  net,
  state,
  down,
  alone,
  onChange,
  onPick,
  onStop,
}: CausesProps) {
  const { quake } = state;
  const near = quake && nearestSite(net.network.sites, quake.lon, quake.lat);
  return (
    <section className="causes">
      {quake && near && (
        <div className="cause">
          <h2>Magnitude {quake.magnitude.toFixed(1)} earthquake</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Remove the earthquake"
            onClick={() => onChange({ ...state, quake: null })}
          >
            <X size={16} />
          </button>
          <p className="cause-place">
            {near.km < 1 ? 'Right under' : `${km(near.km)} from`} {near.site.name}.
            Click the chart to move it, or{' '}
            <SitePicker
              net={net}
              label="Move the earthquake under a site"
              prompt="put it under a site"
              onPick={(code) => {
                const { lon, lat } = net.site.get(code)!;
                onChange({ ...state, quake: { ...quake, lon, lat } });
              }}
            />
          </p>
          <Slider
            label="Magnitude"
            {...LIMITS.magnitude}
            step={0.1}
            value={quake.magnitude}
            text={quake.magnitude.toFixed(1)}
            onChange={(magnitude) =>
              onChange({ ...state, quake: { ...quake, magnitude } })
            }
          />
          <Slider
            label="Depth"
            {...LIMITS.depthKm}
            step={5}
            value={quake.depthKm}
            text={`${quake.depthKm} km`}
            onChange={(depthKm) =>
              onChange({ ...state, quake: { ...quake, depthKm } })
            }
          />
        </div>
      )}
      {down.length === 0 && quake && near && <p>{whyNoneStop(quake, near.km)}</p>}
      <ul className="down-list">
        {down.map(({ site, days, mmi, isSet }) => {
          const loss = alone.get(site.code) ?? 0;
          const setDays = (value: number | null) =>
            onChange({ ...state, stops: withValue(state.stops, site.code, value) });
          return (
            <li key={site.code}>
              <span
                className={`mark is-${days.likely <= 0 ? 'idle' : loss > 0 ? 'exposed' : 'covered'}`}
                aria-hidden="true"
              />
              <button
                type="button"
                className="down-name"
                onClick={() => onPick(site.code)}
              >
                {site.name}
              </button>
              <DaysInput
                label={`Days ${site.name} is down`}
                days={days.likely}
                onChange={setDays}
              />
              {isSet && mmi === null ? (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Let ${site.name} run`}
                  onClick={() => setDays(null)}
                >
                  <X size={16} />
                </button>
              ) : (
                <span />
              )}
              {mmi !== null && (
                <span className="down-note">
                  Shaking {shakingWords(mmi)}.{' '}
                  {isSet ? (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setDays(null)}
                    >
                      Use the estimate
                    </button>
                  ) : (
                    `Estimate: ${dayRange(days.low, days.high)}.`
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="cause-place">
        Click another site to stop it too, or{' '}
        <SitePicker
          net={net}
          label="Stop another site"
          prompt="choose it by name"
          except={new Set(down.map((d) => d.site.code))}
          onPick={onStop}
        />
        {quake === null && ' Click anywhere else to add an earthquake.'}
      </p>
    </section>
  );
}

function whyNoneStop({ magnitude, depthKm }: Quake, km: number): string {
  const { maxDistanceKm } = INTENSITY_RANGE;
  if (Math.hypot(km, depthKm) > maxDistanceKm) {
    return `No site is within ${maxDistanceKm} km, as far as the formula for shaking goes. Move it closer to one.`;
  }
  return magnitude < LIMITS.magnitude.max
    ? 'The shaking is too weak to stop a site. Move it closer, or make it stronger.'
    : 'The shaking is too weak to stop a site. Move it closer.';
}

function Slider({
  label,
  text,
  onChange,
  ...input
}: {
  label: string;
  text: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        {...input}
        aria-valuetext={text}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output htmlFor={id} className="number">
        {text}
      </output>
    </div>
  );
}

/** A whole number of days. Keeps half-typed text to itself. */
function DaysInput({
  label,
  days,
  onChange,
}: {
  label: string;
  days: number;
  onChange: (days: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const { min, max } = LIMITS.days;
  return (
    <label className="days-input">
      <span className="sr-only">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={draft ?? Math.round(days)}
        onChange={(event) => {
          setDraft(event.target.value);
          const value = event.target.valueAsNumber;
          if (Number.isFinite(value)) {
            onChange(Math.round(Math.min(max, Math.max(min, value))));
          }
        }}
        onBlur={() => setDraft(null)}
      />
      <span aria-hidden="true">days</span>
    </label>
  );
}
