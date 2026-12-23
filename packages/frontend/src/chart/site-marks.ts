import type { IndexedNetwork, Site } from '@rayfin-app/shared';

import { makesNote } from '@/model/words';

import type { SiteMark, Tone } from './Chart';

/** Every site as a mark. `state` speaks for the ones something is wrong with. */
export function siteMarks(
  net: IndexedNetwork,
  state: (site: Site) => { tone: Tone; note: string } | null
): SiteMark[] {
  return net.network.sites.map((site) => {
    const { code, name, place, kind, lon, lat } = site;
    const { tone, note } = state(site) ?? {
      tone: 'idle' as const,
      note: makesNote(net, site),
    };
    return { code, name, place, kind, lon, lat, tone, note };
  });
}
