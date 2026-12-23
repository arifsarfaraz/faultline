/**
 * What the server functions return.
 *
 * These are `type` aliases on purpose. Rayfin's generator copies an alias in
 * full, but writes an interface from another package by name only, which then
 * does not compile in the browser app.
 */
export type FeedReport = {
  source: string;
  status: 'ok' | 'failed';
  checkedAt: string;
  succeededAt: string | null;
  itemCount: number;
  message: string | null;
};

export type RefreshResult = {
  me: { profileId: string; displayName: string };
  feeds: FeedReport[];
};

export type OpenIncidentResult =
  | { ok: true; incidentId: string; isNew: boolean }
  | {
      ok: false;
      code: 'unknown-site' | 'unknown-event' | 'not-touched';
      message: string;
    };

export type UpdateIncidentResult =
  | { ok: true; version: number }
  | {
      ok: false;
      code: 'not-found' | 'stale' | 'not-allowed' | 'invalid';
      message: string;
    };

export type SetNameResult =
  | { ok: true; displayName: string }
  | { ok: false; code: 'invalid'; message: string };
