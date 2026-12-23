import {
  actionWindow,
  assess,
  DAYS_MAX,
  distanceKm,
  impactOn,
  INTENSITY_RANGE,
  lostProfit,
  OPTION,
  type Assessment,
  type Changes,
  type DaysDown,
  type Hazard,
  type IndexedNetwork,
  type Option,
  type Outage,
  type Site,
  type Window,
} from '@rayfin-app/shared';

export interface Quake {
  lon: number;
  lat: number;
  magnitude: number;
  depthKm: number;
}

/** Everything someone set. The address holds all of it, so a link is enough. */
export interface WhatIf {
  quake: Quake | null;
  /** Days down, by site. Zero keeps a site running through the earthquake. */
  stops: Readonly<Record<string, number>>;
  /** Extra days in stock, by item. */
  stock: Readonly<Record<string, number>>;
  /** Items with another maker on call. */
  second: readonly string[];
  /** Days sooner back, by site. */
  sooner: Readonly<Record<string, number>>;
}

export const EMPTY: WhatIf = {
  quake: null,
  stops: {},
  stock: {},
  second: [],
  sooner: {},
};

export const LIMITS = {
  magnitude: { min: INTENSITY_RANGE.minMagnitude, max: INTENSITY_RANGE.maxMagnitude },
  depthKm: { min: 5, max: 100 },
  days: { min: 0, max: DAYS_MAX },
  stock: { min: 0, max: 90 },
} as const;

export interface DownSite {
  site: Site;
  days: DaysDown;
  /** Strength of shaking, when the earthquake reaches it. */
  mmi: number | null;
  /** Someone set the days, so the shaking no longer decides them. */
  isSet: boolean;
}

export interface WhatIfResult {
  down: DownSite[];
  outages: Outage[];
  /** Loss with nothing prepared. */
  atStakeUsd: number;
  /** With every change made. */
  after: Assessment;
  /** The same for the shortest and longest outage. Null when all are set. */
  range: { low: number; high: number } | null;
  window: Window | null;
}

export function isEmpty({ quake, stops }: WhatIf): boolean {
  return !quake && Object.keys(stops).length === 0;
}

export function hasChanges({ stock, second, sooner }: WhatIf): boolean {
  return (
    second.length > 0 ||
    Object.keys(stock).length > 0 ||
    Object.keys(sooner).length > 0
  );
}

export function changesOf({ stock, second, sooner }: WhatIf): Changes {
  return {
    extraStockDays: stock,
    recoverSooner: sooner,
    backups: second.map((item) => ({
      item,
      share: OPTION.backupShare,
      fromDay: OPTION.backupFromDay,
    })),
  };
}

/** Takes one of the engine's suggestions on board. */
export function withOption(state: WhatIf, { kind, target }: Option): WhatIf {
  const more = (now: Readonly<Record<string, number>>, days: number) => ({
    ...now,
    [target]: (now[target] ?? 0) + days,
  });
  switch (kind) {
    case 'stock':
      return { ...state, stock: more(state.stock, OPTION.stockDays) };
    case 'recovery':
      return { ...state, sooner: more(state.sooner, OPTION.recoverDays) };
    case 'backup':
      return { ...state, second: [...new Set([...state.second, target])] };
  }
}

/** Sets a value, or removes it at `empty`. */
export function withValue(
  values: Readonly<Record<string, number>>,
  key: string,
  value: number | null
): Record<string, number> {
  const next = { ...values };
  if (value === null) delete next[key];
  else next[key] = value;
  return next;
}

export function quakeAsHazard(quake: Quake): Hazard {
  return {
    ...quake,
    key: 'what-if',
    kind: 'quake',
    title: 'your earthquake',
    windKph: null,
    alert: null,
    startedAt: '',
    updatedAt: '',
    url: '',
    bands: [],
  };
}

/** Every site the earthquake or someone's choice stops, the longest first. */
export function downSites(net: IndexedNetwork, state: WhatIf): DownSite[] {
  const hazard = state.quake && quakeAsHazard(state.quake);
  const down: DownSite[] = [];
  for (const site of net.network.sites) {
    const impact = hazard && impactOn(site, hazard);
    const set = state.stops[site.code];
    const days =
      set === undefined ? impact?.days : { low: set, likely: set, high: set };
    if (!days) continue;
    down.push({
      site,
      days,
      mmi: impact?.shaking?.mmi ?? null,
      isSet: set !== undefined,
    });
  }
  return down.sort((a, b) => b.days.likely - a.days.likely);
}

export function evaluate(net: IndexedNetwork, state: WhatIf): WhatIfResult {
  const down = downSites(net, state);
  const outagesFor = (pick: keyof DaysDown): Outage[] =>
    down
      .filter((d) => d.days[pick] > 0)
      .map((d) => ({ site: d.site.code, days: d.days[pick] }));
  const outages = outagesFor('likely');
  const changes = changesOf(state);
  const after = assess(net, outages, changes);
  const isGuess = down.some((d) => !d.isSet);
  return {
    down,
    outages,
    atStakeUsd: hasChanges(state) ? lostProfit(net, outages) : after.lostProfitUsd,
    after,
    range: isGuess
      ? {
          low: lostProfit(net, outagesFor('low'), changes),
          high: lostProfit(net, outagesFor('high'), changes),
        }
      : null,
    window: actionWindow(net, outages, after, changes),
  };
}

/** The outages of a real or replayed event, ready to plan for. */
export function planFor(outages: readonly Outage[]): Record<string, string> {
  const days = outages
    .filter((o) => o.days >= 0.5)
    .map((o) => [o.site, Math.round(o.days)]);
  return toParams({ ...EMPTY, stops: Object.fromEntries(days) });
}

/** The site a place is closest to, for saying where it is. */
export function nearestSite(sites: readonly Site[], lon: number, lat: number) {
  return sites
    .map((site) => ({ site, km: distanceKm([site.lon, site.lat], [lon, lat]) }))
    .reduce((a, b) => (b.km < a.km ? b : a));
}

export function toParams(state: WhatIf): Record<string, string> {
  const { quake, stops, stock, second, sooner } = state;
  const params: Record<string, string> = {};
  if (quake) {
    params.quake = [
      Number(quake.lon.toFixed(3)),
      Number(quake.lat.toFixed(3)),
      quake.magnitude.toFixed(1),
      Math.round(quake.depthKm),
    ].join('_');
  }
  const pairs = (values: Readonly<Record<string, number>>) =>
    Object.entries(values)
      .map(([key, value]) => `${key}.${Math.round(value)}`)
      .join('_');
  if (Object.keys(stops).length > 0) params.stop = pairs(stops);
  if (Object.keys(stock).length > 0) params.stock = pairs(stock);
  if (Object.keys(sooner).length > 0) params.sooner = pairs(sooner);
  if (second.length > 0) params.second = second.join('_');
  return params;
}

/** Reads a link. Whatever it does not recognise is left out, never guessed. */
export function fromParams(params: URLSearchParams, net: IndexedNetwork): WhatIf {
  const pairs = (
    name: string,
    known: ReadonlyMap<string, unknown>,
    { min, max }: { min: number; max: number }
  ) => {
    const values: Record<string, number> = {};
    for (const pair of (params.get(name) ?? '').split('_')) {
      const match = /^([A-Z][A-Z0-9-]*)\.(\d{1,4})$/.exec(pair);
      if (!match || !known.has(match[1])) continue;
      values[match[1]] = Math.min(max, Math.max(min, Number(match[2])));
    }
    return values;
  };
  const second = (params.get('second') ?? '')
    .split('_')
    .filter((code) => net.item.has(code));
  return {
    quake: readQuake(params.get('quake')),
    stops: pairs('stop', net.site, LIMITS.days),
    stock: pairs('stock', net.item, LIMITS.stock),
    second: [...new Set(second)],
    sooner: pairs('sooner', net.site, LIMITS.days),
  };
}

function readQuake(text: string | null): Quake | null {
  const parts = (text ?? '').split('_');
  if (parts.length !== 4 || parts.some((p) => !/^-?\d{1,3}(\.\d+)?$/.test(p))) {
    return null;
  }
  const [lon, lat, magnitude, depthKm] = parts.map(Number);
  if (Math.abs(lon) > 180 || Math.abs(lat) > 85) return null;
  const hold = (value: number, { min, max }: { min: number; max: number }) =>
    Math.min(max, Math.max(min, value));
  return {
    lon,
    lat,
    magnitude: hold(magnitude, LIMITS.magnitude),
    depthKm: hold(depthKm, LIMITS.depthKm),
  };
}
