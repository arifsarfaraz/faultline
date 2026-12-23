import { indexNetwork, sampleNetwork } from '@rayfin-app/shared';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import App from '@/App';
import { Surroundings } from '@/app/Surroundings';
import { demoBackend } from '@/backend/demo-backend';
import type { Backend, LiveHazard } from '@/backend/types';

export const net = indexNetwork(sampleNetwork());

/** Opens the whole app at an address, on data kept in memory. */
export function visit(hash: string, backend: Backend = demoBackend()) {
  window.history.replaceState(null, '', hash);
  act(() => void window.dispatchEvent(new HashChangeEvent('hashchange')));
  render(
    <Surroundings>
      <App connection={{ backend, suggestedName: 'Maya' }} />
    </Surroundings>
  );
  return { backend, user: userEvent.setup() };
}

export const goTo = (hash: string) =>
  act(async () => {
    window.location.hash = hash;
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

export const incidentCard = () =>
  screen.findByRole('region', { name: 'Incident' });
export const details = () =>
  screen.findByRole('complementary', { name: 'Details' });

/** A live earthquake an hour ago, under Hsinchu unless told otherwise. */
export const quake = (change: Partial<LiveHazard> = {}): LiveHazard => ({
  key: 'usgs:test',
  kind: 'quake',
  title: '9 km S of Hsinchu, Taiwan',
  lat: 24.72,
  lon: 120.97,
  magnitude: 7,
  depthKm: 10,
  windKph: null,
  alert: null,
  startedAt: new Date(Date.now() - 3_600_000).toISOString(),
  updatedAt: new Date().toISOString(),
  url: 'https://earthquake.usgs.gov/earthquakes/eventpage/test',
  bands: [],
  matches: null,
  ...change,
});

export const nearKumamoto = (change: Partial<LiveHazard> = {}) =>
  quake({ title: 'Kumamoto, Japan', lat: 32.79, lon: 130.754, ...change });
