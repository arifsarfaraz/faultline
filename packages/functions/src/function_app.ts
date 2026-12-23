import {
  UserDataFunctions,
  type RayfinContext,
  type WithSql,
} from '@microsoft/fabric-user-data-functions';
import type {
  OpenIncidentResult,
  RefreshResult,
  SetNameResult,
  UniversalAppSchema,
  UpdateIncidentResult,
} from '@rayfin-app/shared';

import { refreshFeeds } from './feeds.js';
import { openIncident, updateIncident } from './incidents.js';
import { ensureNetwork } from './network.js';
import { ensureProfile, renameProfile } from './profiles.js';

const udf = new UserDataFunctions();

/** Called when the app opens and every few minutes after that. */
udf.func(
  'refresh',
  async (
    suggestedName: string,
    ctx: RayfinContext<UniversalAppSchema> & WithSql
  ): Promise<RefreshResult> => {
    await ensureNetwork(ctx.sql);
    const [me, feeds] = await Promise.all([
      ensureProfile(ctx.sql, ctx.user.id, suggestedName),
      refreshFeeds(ctx.sql),
    ]);
    return { me, feeds };
  },
  []
);

udf.func(
  'setMyName',
  async (
    name: string,
    ctx: RayfinContext<UniversalAppSchema> & WithSql
  ): Promise<SetNameResult> => renameProfile(ctx.sql, ctx.user.id, name),
  []
);

udf.func(
  'openIncident',
  async (
    hazardKey: string,
    siteCode: string,
    isDrill: boolean,
    ctx: RayfinContext<UniversalAppSchema> & WithSql
  ): Promise<OpenIncidentResult> => {
    const me = await ensureProfile(ctx.sql, ctx.user.id);
    return openIncident(ctx.sql, me, hazardKey, siteCode, isDrill);
  },
  []
);

udf.func(
  'updateIncident',
  async (
    entryId: string,
    incidentId: string,
    version: number,
    action: string,
    note: string | null,
    days: number | null,
    ctx: RayfinContext<UniversalAppSchema> & WithSql
  ): Promise<UpdateIncidentResult> => {
    const me = await ensureProfile(ctx.sql, ctx.user.id);
    return updateIncident(ctx.sql, me, {
      entryId,
      incidentId,
      version,
      action,
      note,
      days,
    });
  },
  []
);
