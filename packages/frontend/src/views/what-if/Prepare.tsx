import {
  holdingCostUsd,
  OPTION,
  whatHelps,
  type IndexedNetwork,
} from '@rayfin-app/shared';
import { Minus, Plus, X } from 'lucide-react';
import { useDeferredValue, useMemo, type ReactNode } from 'react';

import {
  changesOf,
  hasChanges,
  LIMITS,
  withOption,
  withValue,
  type WhatIf,
  type WhatIfResult,
} from '@/model/what-if';
import { itemName, optionWords } from '@/model/words';
import { days as dayWords, money, percent } from '@/ui/format';

interface PrepareProps {
  net: IndexedNetwork;
  state: WhatIf;
  result: WhatIfResult;
  onChange: (next: WhatIf) => void;
}

/** Builds a plan one step at a time, always offering the next best step. */
export function Prepare({ net, state, result, onChange }: PrepareProps) {
  // Ranking takes a dozen solves, so sliders are allowed to go first.
  const settled = useDeferredValue(result);
  const settledState = useDeferredValue(state);
  const options = useMemo(
    () =>
      whatHelps(net, settled.outages, {
        changes: changesOf(settledState),
        base: settled.after,
        limit: 4,
      }),
    [net, settled, settledState]
  );
  const { stock, second, sooner } = state;
  const holding = Object.entries(stock).reduce(
    (sum, [item, days]) => sum + holdingCostUsd(net, item, days),
    0
  );
  const left = result.after.lostProfitUsd;

  if (!hasChanges(state) && options.length === 0) return null;
  return (
    <section className="panel-part prepare">
      <h2>Prepare for it</h2>
      {hasChanges(state) && (
        <ul className="plan">
          {second.map((code) => (
            <Step key={`second ${code}`} name={itemName(net, code)}>
              <span>
                another maker on call, for {percent(OPTION.backupShare)} of
                normal use from day {OPTION.backupFromDay}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={`Drop the other maker of ${itemName(net, code)}`}
                onClick={() =>
                  onChange({ ...state, second: second.filter((c) => c !== code) })
                }
              >
                <X size={16} />
              </button>
            </Step>
          ))}
          {Object.entries(stock).map(([code, days]) => (
            <Step key={`stock ${code}`} name={itemName(net, code)}>
              <span>{dayWords(days)} more in stock</span>
              <Stepper
                what={`days of ${itemName(net, code)} in stock`}
                value={days}
                step={OPTION.stockDays}
                max={LIMITS.stock.max}
                onChange={(value) =>
                  onChange({ ...state, stock: withValue(stock, code, value) })
                }
              />
            </Step>
          ))}
          {Object.entries(sooner).map(([code, days]) => (
            <Step key={`sooner ${code}`} name={net.site.get(code)!.name}>
              <span>back {dayWords(days)} sooner</span>
              <Stepper
                what={`days ${net.site.get(code)!.name} is back sooner`}
                value={days}
                step={OPTION.recoverDays}
                max={LIMITS.days.max}
                onChange={(value) =>
                  onChange({ ...state, sooner: withValue(sooner, code, value) })
                }
              />
            </Step>
          ))}
        </ul>
      )}
      {holding > 0 && (
        <p className="quiet">
          Holding that stock costs about {money(holding)} a year.
        </p>
      )}
      {left <= 0 && hasChanges(state) ? (
        <p>
          With this in place, every order can still be filled
          {result.range && result.range.high > 0
            ? ' if the sites are down as long as expected.'
            : '.'}
        </p>
      ) : (
        options.length > 0 && (
          <>
            {hasChanges(state) && <h3>What would help next</h3>}
            <ul className="next-steps">
              {options.map((option) => {
                const [subject, change] = optionWords(net, option);
                return (
                  <li key={`${option.kind}-${option.target}`}>
                    <span>
                      <strong>{subject}</strong>: {change}
                      <em>
                        Saves {money(option.savedUsd)}
                        {option.yearlyCostUsd !== null &&
                          `, costs about ${money(option.yearlyCostUsd)} a year`}
                      </em>
                    </span>
                    <button
                      type="button"
                      className="button"
                      aria-label={`Add: ${subject}, ${change}`}
                      onClick={() => onChange(withOption(state, option))}
                    >
                      <Plus size={15} aria-hidden="true" /> Add
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )
      )}
    </section>
  );
}

function Step({ name, children }: { name: string; children: ReactNode }) {
  return (
    <li>
      <strong>{name}</strong>
      {children}
    </li>
  );
}

/** Down to zero removes the step. */
function Stepper({
  what,
  value,
  step,
  max,
  onChange,
}: {
  what: string;
  value: number;
  step: number;
  max: number;
  onChange: (value: number | null) => void;
}) {
  return (
    <span className="stepper">
      <button
        type="button"
        aria-label={`Fewer ${what}`}
        onClick={() => onChange(value - step > 0 ? value - step : null)}
      >
        <Minus size={14} />
      </button>
      <button
        type="button"
        aria-label={`More ${what}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + step))}
      >
        <Plus size={14} />
      </button>
    </span>
  );
}
