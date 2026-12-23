import {
  networkFromRecords,
  type IncidentRecord,
  type IndexedNetwork,
  type RefreshResult,
} from '@rayfin-app/shared';
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query';

import { useConnection } from './context';
import type { LiveHazard, ScenarioDraft, UpdateRequest } from './types';

const MINUTE = 60_000;

/**
 * Every call is safe to repeat: reads by nature, and changes because the server
 * recognises one it has already made. So a passing gateway error is retried.
 */
export function createQueryClient(): QueryClient {
  const wait = (attempt: number) => Math.min(4000, 700 * 2 ** attempt);
  return new QueryClient({
    defaultOptions: {
      queries: { retry: 2, retryDelay: wait, staleTime: MINUTE },
      mutations: { retry: 2, retryDelay: wait },
    },
  });
}

export function useNetwork(): IndexedNetwork {
  const { backend, suggestedName } = useConnection();
  return useSuspenseQuery({
    queryKey: ['network'],
    staleTime: Infinity,
    queryFn: async () => {
      let records = await backend.network();
      if (records.sites.length === 0) {
        // The very first visit. Refreshing puts the sample in place.
        await backend.refresh(suggestedName);
        records = await backend.network();
      }
      return networkFromRecords(records);
    },
  }).data;
}

const NO_HAZARDS: LiveHazard[] = [];
const NO_INCIDENTS: IncidentRecord[] = [];

export function useHazards() {
  const { backend } = useConnection();
  const query = useQuery({
    queryKey: ['hazards'],
    queryFn: () => backend.hazards(),
    refetchInterval: 5 * MINUTE,
  });
  return { ...query, hazards: query.data ?? NO_HAZARDS };
}

/**
 * Asks the server to check the feeds, then reads the events again if any feed
 * brought something new. Also says who the server thinks we are.
 */
export function useRefresh() {
  const { backend, suggestedName } = useConnection();
  const client = useQueryClient();
  return useQuery({
    queryKey: ['refresh'],
    queryFn: async () => {
      const last = client.getQueryData<RefreshResult>(['refresh']);
      const result = await backend.refresh(suggestedName);
      // Here, not in an effect: that would run once for every component that asks.
      if (readTimes(result) !== readTimes(last)) void readEventsAgain(client);
      return result;
    },
    refetchInterval: 5 * MINUTE,
    staleTime: 4 * MINUTE,
  });
}

const readTimes = (result?: RefreshResult) =>
  result?.feeds.map((feed) => feed.succeededAt).join();

async function readEventsAgain(client: QueryClient) {
  const events = client.getQueryCache().find({ queryKey: ['hazards'] });
  // A first read still on its way may have left before the new ones were stored.
  if (events?.state.data === undefined) await events?.promise?.catch(() => null);
  await client.invalidateQueries({ queryKey: ['hazards'] });
}

/** Live incidents and drills together. */
export function useIncidents() {
  const { backend } = useConnection();
  const query = useQuery({
    queryKey: ['incidents'],
    queryFn: () => backend.incidents(),
    // Colleagues work on the same list.
    refetchInterval: MINUTE / 2,
    staleTime: MINUTE / 6,
  });
  return { ...query, incidents: query.data ?? NO_INCIDENTS };
}

/** Read again whenever the incident's version moves. */
export function useEntries(incident: IncidentRecord | null) {
  const { backend } = useConnection();
  return useQuery({
    queryKey: ['entries', incident?.id, incident?.version],
    queryFn: () => backend.entries(incident!.id),
    enabled: incident !== null,
    placeholderData: (previous, last) =>
      last?.queryKey[1] === incident?.id ? previous : undefined,
  });
}

export function useOpenIncident() {
  const { backend } = useConnection();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (wanted: {
      hazardKey: string;
      siteCode: string;
      isDrill: boolean;
    }) =>
      backend.openIncident(wanted.hazardKey, wanted.siteCode, wanted.isDrill),
    onSettled: () => client.invalidateQueries({ queryKey: ['incidents'] }),
  });
}

export function useUpdateIncident() {
  const { backend } = useConnection();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (request: UpdateRequest) => backend.updateIncident(request),
    onSettled: () => client.invalidateQueries({ queryKey: ['incidents'] }),
  });
}

export function useSetMyName() {
  const { backend } = useConnection();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => backend.setMyName(name),
    onSuccess: (result) => {
      if (!result.ok) return;
      client.setQueryData<RefreshResult>(['refresh'], (old) =>
        old && {
          ...old,
          me: { ...old.me, displayName: result.displayName },
        }
      );
    },
  });
}

export function useScenarios() {
  const { backend } = useConnection();
  return useQuery({
    queryKey: ['scenarios'],
    queryFn: () => backend.scenarios(),
  });
}

export function useSaveScenario() {
  const { backend } = useConnection();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (draft: ScenarioDraft) => backend.saveScenario(draft),
    onSettled: () => client.invalidateQueries({ queryKey: ['scenarios'] }),
  });
}

export function useDeleteScenario() {
  const { backend } = useConnection();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => backend.deleteScenario(id),
    onSettled: () => client.invalidateQueries({ queryKey: ['scenarios'] }),
  });
}
