import { lostProfit, type IndexedNetwork, type LonLat } from '@rayfin-app/shared';
import { useMemo, useState } from 'react';

import { go, hrefTo, useRoute } from '@/app/router';
import { useNetwork } from '@/backend/queries';
import { Chart, type EventOnChart } from '@/chart/Chart';
import { siteMarks } from '@/chart/site-marks';
import { boxAround, type Box } from '@/chart/view';
import { supplyFlow } from '@/model/situation';
import {
  changesOf,
  downSites,
  EMPTY,
  evaluate,
  fromParams,
  hasChanges,
  isEmpty,
  nearestSite,
  quakeAsHazard,
  toParams,
  withValue,
  type WhatIf,
} from '@/model/what-if';
import { days as dayWords, money } from '@/ui/format';
import { ChartKey } from '@/views/now/ChartKey';
import { LostBikes } from '@/views/parts/LostBikes';

import { Causes } from './Causes';
import { Cost } from './Cost';
import { Prepare } from './Prepare';
import { Saved } from './Saved';
import { Starters } from './Starters';

import './what-if.css';

const FIRST_QUAKE = { magnitude: 7, depthKm: 10 };
/** Pixels to a degree. Below this the rings of an earthquake are a dot. */
const CLOSE_UP = 14;

export function WhatIfView() {
  const net = useNetwork();
  const { params } = useRoute();
  // The address is the only copy of what was set, so any moment can be shared.
  const state = useMemo(() => fromParams(params, net), [params, net]);
  const set = (next: WhatIf) =>
    go(hrefTo('what-if', null, toParams(next)), { replace: true });

  const result = useMemo(() => evaluate(net, state), [net, state]);
  const [focus, setFocus] = useState(() => focusFor(net, state));
  const [picked, setPicked] = useState<string | null>(null);

  /** What each site that is down still costs on its own, after preparing. */
  const alone = useMemo(() => {
    const changes = changesOf(state);
    return new Map(
      result.outages.map((outage) => [
        outage.site,
        lostProfit(net, [outage], changes),
      ])
    );
  }, [net, result.outages, state]);
  const worst = [...alone].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  const shown = picked !== null && alone.has(picked) ? picked : worst;

  const marks = useMemo(
    () =>
      siteMarks(net, (site) => {
        const loss = alone.get(site.code);
        if (loss === undefined) return null;
        const { likely } = result.down.find((d) => d.site === site)!.days;
        return loss > 0
          ? {
              tone: 'exposed',
              note: `Down ${dayWords(likely)}. Costs ${money(loss)} on its own.`,
            }
          : {
              tone: 'covered',
              note: `Down ${dayWords(likely)}. Stock and other makers cover it.`,
            };
      }),
    [net, alone, result.down]
  );
  const events: EventOnChart[] = useMemo(
    () =>
      state.quake
        ? [
            {
              hazard: quakeAsHazard(state.quake),
              title: `Magnitude ${state.quake.magnitude.toFixed(1)}, yours`,
              note: `${state.quake.depthKm} km deep. Rings: how hard the ground shook.`,
            },
          ]
        : [],
    [state.quake]
  );
  const flows = useMemo(() => (shown ? supplyFlow(net, shown) : []), [net, shown]);
  const tones = useMemo(() => new Set(marks.map((m) => m.tone)), [marks]);
  const kinds = useMemo(() => new Set(events.map((e) => e.hazard.kind)), [events]);

  const placeQuake = ([lon, lat]: LonLat, scale: number) => {
    const next = {
      ...state,
      quake: { ...(state.quake ?? FIRST_QUAKE), lon, lat },
    };
    set(next);
    // Go there the first time only. After that people choose their own view.
    if (!state.quake && scale < CLOSE_UP) setFocus(focusFor(net, next));
  };
  const stopSite = (code: string) => {
    setPicked(code);
    if (result.down.some((d) => d.site.code === code)) return;
    // The worst case to begin with, as on the page with the weak points.
    const { recoverDays } = net.site.get(code)!;
    set({ ...state, stops: withValue(state.stops, code, recoverDays) });
  };
  const open = (next: WhatIf) => {
    go(hrefTo('what-if', null, toParams(next)));
    setPicked(null);
    setFocus(focusFor(net, next));
  };

  return (
    <main className="workspace">
      <div className="workspace-chart is-single">
        <Chart
          label="Chart to place an earthquake or stop a site"
          sites={marks}
          selected={shown}
          onSelect={stopSite}
          events={events}
          flows={flows}
          focus={focus}
          onPlace={placeQuake}
        >
          <ChartKey tones={tones} kinds={kinds} hasFlows={flows.length > 0} />
        </Chart>
      </div>
      <aside className="panel" aria-label="What if">
        <div className="panel-inner">
          <header className="what-if-header">
            <h1>What if…</h1>
            {!isEmpty(state) && (
              <button type="button" className="text-button" onClick={() => open(EMPTY)}>
                Start over
              </button>
            )}
          </header>
          {isEmpty(state) ? (
            <Starters net={net} onOpen={open} onStop={stopSite} />
          ) : (
            <>
              <Causes
                net={net}
                state={state}
                down={result.down}
                alone={alone}
                onChange={set}
                onPick={setPicked}
                onStop={stopSite}
              />
              <Cost result={result} isPrepared={hasChanges(state)} />
              <LostBikes net={net} assessment={result.after} />
              <Prepare net={net} state={state} result={result} onChange={set} />
            </>
          )}
          <Saved
            state={state}
            net={net}
            lostProfitUsd={result.after.lostProfitUsd}
            onOpen={open}
          />
        </div>
      </aside>
    </main>
  );
}

/** Enough of the chart to see what happened and who waits for it. */
function focusFor(net: IndexedNetwork, state: WhatIf): Box {
  const at = ({ lon, lat }: { lon: number; lat: number }): LonLat => [lon, lat];
  if (isEmpty(state)) return boxAround(net.network.sites.map(at), 1)!;
  const down = downSites(net, state).map((d) => d.site);
  const waiting = down.flatMap((from) =>
    supplyFlow(net, from.code)
      .filter((flow) => flow.step === 1)
      .map((flow) => net.site.get(flow.to)!)
      .filter((to) => Math.abs(to.lon - from.lon) < 40)
  );
  const { quake } = state;
  const near =
    quake && down.length === 0
      ? [nearestSite(net.network.sites, quake.lon, quake.lat).site]
      : [];
  return boxAround(
    [...(quake ? [quake] : []), ...down, ...waiting, ...near].map(at),
    3
  )!;
}
