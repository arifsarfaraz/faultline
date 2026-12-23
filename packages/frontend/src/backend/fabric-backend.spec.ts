import { describe, expect, it, vi } from 'vitest';

import type { AppClient } from '@/lib/rayfin-client';

import { fabricBackend } from './fabric-backend';
import type { ScenarioDraft } from './types';

const draft: ScenarioDraft = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Chips for a month',
  kind: 'outage',
  definition: 'stop=KMJ.30',
  lostProfitUsd: 0,
};

/** A backend on a pretend client, of which each test fills in what it needs. */
const backendOn = (data: object) =>
  fabricBackend({ data, functions: {} } as unknown as AppClient, 'me');

describe('the backend on Fabric', () => {
  it('counts a plan as saved when an earlier try already saved it', async () => {
    const create = vi
      .fn()
      .mockRejectedValue(
        new Error('GraphQL errors: A record with the same unique value already exists.')
      );
    await expect(
      backendOn({ Scenario: { create } }).saveScenario(draft)
    ).resolves.toBeUndefined();
    expect(create.mock.calls[0][0]).toMatchObject({ id: draft.id, owner_id: 'me' });
  });

  it('says so when a plan could not be saved', async () => {
    const create = vi.fn().mockRejectedValue(new Error('HTTP Error 502'));
    await expect(
      backendOn({ Scenario: { create } }).saveScenario(draft)
    ).rejects.toThrow('502');
  });

  it('reads open incidents apart, so drills can never push one out', async () => {
    const asked: unknown[] = [];
    const query = {
      orderBy: () => query,
      where: (filter: unknown) => {
        asked.push(filter);
        return query;
      },
      first: () => query,
      execute: () => Promise.resolve([]),
    };
    await backendOn({ Incident: { select: () => query } }).incidents();
    expect(asked).toEqual([
      { isDrill: { eq: false }, status: { neq: 'closed' } },
      { isDrill: { eq: false }, status: { eq: 'closed' } },
      { isDrill: { eq: true } },
    ]);
  });
});
