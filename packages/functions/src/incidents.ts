import type { SqlClient } from '@microsoft/fabric-user-data-functions';
import {
  actionWindow,
  assess,
  checkChange,
  estimateImpact,
  findReplay,
  impactOn,
  incidentKey,
  type Hazard,
  type HazardEventRecord,
  type IncidentStatus,
  type OpenIncidentResult,
  type UpdateIncidentResult,
} from '@rayfin-app/shared';

import { isDuplicate, readJson, readValue, transaction, utc } from './db.js';
import { readNetwork } from './network.js';
import type { Me } from './profiles.js';

/**
 * Opens an incident for one site and one event.
 *
 * The caller names the two. Every number comes from stored data, worked out
 * here, so nobody can record an estimate the model did not make. Opening the
 * same one twice returns the first.
 */
export async function openIncident(
  sql: SqlClient,
  me: Me,
  hazardKey: string,
  siteCode: string,
  isDrill: boolean
): Promise<OpenIncidentResult> {
  const found = isDrill
    ? { hazard: findReplay(hazardKey), matches: undefined }
    : await findHazard(sql, hazardKey);
  const { hazard } = found;
  if (!hazard) {
    return {
      ok: false,
      code: 'unknown-event',
      message: 'This event is no longer in the live feeds.',
    };
  }
  const net = await readNetwork(sql);
  const site = net.site.get(siteCode);
  if (!site) {
    return { ok: false, code: 'unknown-site', message: 'There is no such site.' };
  }
  const knownBand = found.matches && (found.matches[site.code] ?? null);
  const impact = impactOn(site, hazard, knownBand);
  if (!impact) {
    return {
      ok: false,
      code: 'not-touched',
      message: `${site.name} is not touched by this event any more.`,
    };
  }
  const { days, lossUsd, coverDays, window } = estimateImpact(net, impact);
  const key = incidentKey(isDrill, hazard.key, site.code);
  try {
    const id = await readValue(
      sql,
      `${transaction(`
DECLARE @id UNIQUEIDENTIFIER = NEWID(), @now DATETIME2 = SYSUTCDATETIME();
INSERT INTO Incidents (id, [key], isDrill, hazardKey, hazardKind, hazardTitle,
  hazardAt, hazardUrl, hazardLat, hazardLon, magnitude, depthKm, siteCode,
  siteName, distanceKm, mmi, band,
  daysLow, daysLikely, daysHigh, lossLowUsd, lossLikelyUsd, lossHighUsd,
  coverDays, decideByDay, lossIfWaitUsd, status, ownerProfileId, ownerName,
  version, openedAt, updatedAt)
VALUES (@id, @key, @isDrill, @hazardKey, @hazardKind, @hazardTitle,
  @hazardAt, @hazardUrl, @hazardLat, @hazardLon, @magnitude, @depthKm, @siteCode,
  @siteName, @distanceKm, @mmi, @band,
  @daysLow, @daysLikely, @daysHigh, @lossLow, @lossLikely, @lossHigh,
  @coverDays, @decideByDay, @lossIfWait, 'open', @profileId, @displayName,
  1, @now, @now);
INSERT INTO IncidentEntries (id, incident_id, version, kind, days, lossUsd,
  actorProfileId, actorName, at)
VALUES (NEWID(), @id, 1, 'opened', @daysLikely, @lossLikely, @profileId,
  @displayName, @now);`)}
SELECT @id;`,
      {
        ...me,
        key,
        isDrill,
        hazardKey: hazard.key,
        hazardKind: hazard.kind,
        hazardTitle: hazard.title,
        hazardAt: hazard.startedAt,
        hazardUrl: hazard.url,
        hazardLat: hazard.lat,
        hazardLon: hazard.lon,
        magnitude: hazard.magnitude,
        depthKm: hazard.depthKm,
        siteCode: site.code,
        siteName: site.name,
        distanceKm: impact.distanceKm,
        mmi: impact.shaking?.mmi ?? null,
        band: impact.band,
        daysLow: days?.low ?? null,
        daysLikely: days?.likely ?? null,
        daysHigh: days?.high ?? null,
        lossLow: lossUsd?.low ?? null,
        lossLikely: lossUsd?.likely ?? null,
        lossHigh: lossUsd?.high ?? null,
        coverDays,
        decideByDay: window?.decideByDay ?? null,
        lossIfWait: window?.waitUsd ?? null,
      }
    );
    return { ok: true, incidentId: String(id).toLowerCase(), isNew: true };
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    const id = await readValue(
      sql,
      `SELECT id FROM Incidents WHERE [key] = @key`,
      { key }
    );
    // Closed a moment ago, which leaves its key free for a new one.
    if (id === null) return openIncident(sql, me, hazardKey, siteCode, isDrill);
    return { ok: true, incidentId: String(id).toLowerCase(), isNew: false };
  }
}

async function findHazard(
  sql: SqlClient,
  key: string
): Promise<{ hazard: Hazard | null; matches?: Record<string, number> }> {
  type Row = Omit<HazardEventRecord, 'startedAt' | 'updatedAt'> & {
    startedAt: string;
    updatedAt: string;
  };
  const { found } = await readJson<{ found: Row[] }>(
    sql,
    {
      found: `SELECT [key], kind, title, lat, lon, magnitude, depthKm, windKph,
        alert, startedAt, updatedAt, url, matches
        FROM HazardEvents WHERE [key] = @key`,
    },
    { key }
  );
  const row = found[0];
  if (!row) return { hazard: null };
  return {
    matches: row.matches ? JSON.parse(row.matches) : {},
    hazard: {
      key: row.key,
      kind: row.kind,
      title: row.title,
      lat: row.lat,
      lon: row.lon,
      magnitude: row.magnitude ?? null,
      depthKm: row.depthKm ?? null,
      windKph: row.windKph ?? null,
      alert: row.alert ?? null,
      startedAt: utc(row.startedAt),
      updatedAt: utc(row.updatedAt),
      url: row.url,
      bands: [],
    },
  };
}

interface Current {
  id: string;
  hazardKey: string;
  siteCode: string;
  isDrill: boolean;
  status: IncidentStatus;
  version: number;
  daysConfirmed: number | null;
  wasContacted: boolean;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export interface UpdateRequest {
  /** Made up by the caller, so a repeated request is recognised. */
  entryId: string;
  incidentId: string;
  /** The version the caller was looking at. */
  version: number;
  action: string;
  note: string | null;
  days: number | null;
}

/**
 * Moves an incident on and adds a line to its history, both or neither.
 *
 * If someone else changed the incident first, nothing is written and the caller
 * is told. If the same request arrives twice, because an answer got lost on the
 * way, the second one gets the answer to the first.
 */
export async function updateIncident(
  sql: SqlClient,
  me: Me,
  { entryId, incidentId, version, action, note, days }: UpdateRequest
): Promise<UpdateIncidentResult> {
  if (!UUID.test(entryId)) {
    return { ok: false, code: 'invalid', message: 'The request has no valid id.' };
  }
  const { found } = await readJson<{ found: Current[] }>(
    sql,
    {
      found: `SELECT id, hazardKey, siteCode, isDrill, status, version, daysConfirmed,
        CAST(CASE WHEN EXISTS (SELECT 1 FROM IncidentEntries AS e
          WHERE e.incident_id = i.id AND e.kind = 'contacted')
          THEN 1 ELSE 0 END AS BIT) AS wasContacted
        FROM Incidents AS i WHERE id = TRY_CAST(@incidentId AS UNIQUEIDENTIFIER)`,
    },
    { incidentId }
  );
  const before = found[0];
  if (!before) {
    return {
      ok: false,
      code: 'not-found',
      message: 'This incident no longer exists.',
    };
  }
  const stale = {
    ok: false,
    code: 'stale',
    message: 'Someone else changed this incident while you had it open.',
  } as const;
  const answerIfRepeated = async (): Promise<UpdateIncidentResult | null> => {
    const known = await readValue(
      sql,
      `SELECT version FROM IncidentEntries
       WHERE id = @entryId AND incident_id = @id AND actorProfileId = @profileId`,
      { entryId, id: before.id, profileId: me.profileId }
    );
    return known === null ? null : { ok: true, version: Number(known) };
  };
  if (before.version !== version) return (await answerIfRepeated()) ?? stale;

  const change = checkChange(
    before.status,
    {
      wasContacted: before.wasContacted,
      hasAnswer: before.daysConfirmed !== null,
    },
    { action, note, days }
  );
  if (!change.ok) return change;

  let lossUsd: number | null = null;
  let decideByDay: number | null = null;
  let lossIfWait: number | null = null;
  if (change.action === 'confirm') {
    const net = await readNetwork(sql);
    const outages = [{ site: before.siteCode, days: change.days! }];
    const result = assess(net, outages);
    const window = actionWindow(net, outages, result);
    lossUsd = result.lostProfitUsd;
    decideByDay = window?.decideByDay ?? null;
    lossIfWait = window?.waitUsd ?? null;
  }

  // A closed incident gives up its key, so the same site can be hit again.
  const openKey = incidentKey(before.isDrill, before.hazardKey, before.siteCode);
  const key = change.status === 'closed' ? `${openKey}|${before.id}` : openKey;
  try {
    const written = await readValue(
      sql,
      `SET NOCOUNT ON; SET XACT_ABORT ON;
DECLARE @now DATETIME2 = SYSUTCDATETIME();
BEGIN TRANSACTION;
UPDATE Incidents SET
  status = @status, [key] = @key, version = version + 1, updatedAt = @now,
  closedAt = CASE @status WHEN 'closed' THEN COALESCE(closedAt, @now) END,
  ownerProfileId = CASE @action WHEN 'assign' THEN @profileId ELSE ownerProfileId END,
  ownerName = CASE @action WHEN 'assign' THEN @displayName ELSE ownerName END,
  daysConfirmed = CASE @action WHEN 'confirm' THEN @days ELSE daysConfirmed END,
  lossConfirmedUsd = CASE @action WHEN 'confirm' THEN @lossUsd ELSE lossConfirmedUsd END,
  confirmedAt = CASE @action WHEN 'confirm' THEN @now ELSE confirmedAt END,
  decideByDay = CASE @action WHEN 'confirm' THEN @decideByDay ELSE decideByDay END,
  lossIfWaitUsd = CASE @action WHEN 'confirm' THEN @lossIfWait ELSE lossIfWaitUsd END
WHERE id = @id AND version = @version;
IF @@ROWCOUNT = 0
BEGIN
  ROLLBACK TRANSACTION;
  SELECT 0;
  RETURN;
END;
INSERT INTO IncidentEntries (id, incident_id, version, kind, body, days, lossUsd,
  actorProfileId, actorName, at)
VALUES (@entryId, @id, @version + 1, @entry, @note, @days, @lossUsd, @profileId,
  @displayName, @now);
COMMIT TRANSACTION;
SELECT 1;`,
      {
        ...me,
        entryId,
        id: before.id,
        version,
        key,
        action: change.action,
        status: change.status,
        entry: change.entry,
        note: change.note,
        days: change.days,
        lossUsd,
        decideByDay,
        lossIfWait,
      }
    );
    if (Number(written) === 1) return { ok: true, version: version + 1 };
    return (await answerIfRepeated()) ?? stale;
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    const repeated = await answerIfRepeated();
    if (repeated) return repeated;
    return change.action === 'reopen'
      ? {
          ok: false,
          code: 'not-allowed',
          message: 'A newer incident is already open for this site and event.',
        }
      : {
          ok: false,
          code: 'invalid',
          message: 'This request id belongs to another change.',
        };
  }
}
