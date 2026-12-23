/**
 * Function schema types for RayfinClient.
 *
 * AUTO-GENERATED — do not edit manually.
 * Re-generated automatically when function source files change.
 *
 * If this file is not updating automatically, run:
 *   rayfin dev functions apply
 *
 * The schema is a closed object type: only the function names listed
 * below are accepted by RayfinClient.functions.<name>.invoke(...).
 * Adding, renaming, or changing the signature of a udf.func() call
 * regenerates this file and surfaces type errors at every consumer.
 *
 * IMPORTANT: This file must NOT import any Node.js packages — it is
 * resolved by the frontend app's TypeScript compiler.
 */

export type AppFunctionsSchema = {
  refresh: {
    input: { suggestedName: string };
    output: { me: { profileId: string; displayName: string }; feeds: { source: string; status: 'ok' | 'failed'; checkedAt: string; succeededAt: null | string; itemCount: number; message: null | string }[] };
  };
  setMyName: {
    input: { name: string };
    output: { ok: true; displayName: string } | { ok: false; code: 'invalid'; message: string };
  };
  openIncident: {
    input: { hazardKey: string; siteCode: string; isDrill: boolean };
    output: { ok: true; incidentId: string; isNew: boolean } | { ok: false; code: 'unknown-site' | 'unknown-event' | 'not-touched'; message: string };
  };
  updateIncident: {
    input: { entryId: string; incidentId: string; version: number; action: string; note: null | string; days: null | number };
    output: { ok: true; version: number } | { ok: false; code: 'invalid' | 'not-found' | 'stale' | 'not-allowed'; message: string };
  };
};
