import type { SqlClient } from '@microsoft/fabric-user-data-functions';
import {
  bandAt,
  FeedFormatError,
  GDACS_URL,
  packBands,
  parseGdacs,
  parseGdacsOutline,
  parseUsgs,
  USGS_URL,
  type FeedReport,
  type FeedSource,
  type Hazard,
} from '@rayfin-app/shared';

import { isDuplicate, readJson, transaction, utc } from './db.js';

const TIMEOUT_MS = 8000;
/** Room to spare under the column's 4,000 characters. */
const OUTLINE_CHARS = 3900;
/** The screens read 1,000 events. This leaves room for storms and floods. */
const MOST_QUAKES = 900;

interface Place {
  code: string;
  lat: number;
  lon: number;
}

interface Row {
  hazard: Hazard;
  outline: string | null;
  matches: string | null;
  /** The outline could not be read, so keep the one already stored. */
  keepOutline: boolean;
}

interface Fetched {
  rows: Row[];
  /** Anything a person should know about this fetch. */
  message: string | null;
}

/** A failure that can be shown as it is. */
class FeedProblem extends Error {}

const READERS: Record<
  FeedSource,
  (places: readonly Place[]) => Promise<Fetched>
> = { usgs: readUsgs, gdacs: readGdacs };

/**
 * Brings the feeds up to date if their last check is more than ten minutes old.
 *
 * Fabric Apps has no scheduler, so visits drive this. However many people open
 * the app at once, one of them does the fetching.
 */
export async function refreshFeeds(sql: SqlClient): Promise<FeedReport[]> {
  await Promise.all(
    (Object.keys(READERS) as FeedSource[]).map((source) =>
      refreshOne(sql, source)
    )
  );
  const { feeds } = await readJson<{ feeds: FeedReport[] }>(sql, {
    feeds: `SELECT source, status, checkedAt, succeededAt, itemCount, message FROM FeedStatuses ORDER BY source`,
  });
  return feeds.map((feed) => ({
    ...feed,
    checkedAt: utc(feed.checkedAt),
    succeededAt: feed.succeededAt && utc(feed.succeededAt),
  }));
}

async function refreshOne(sql: SqlClient, source: FeedSource): Promise<void> {
  if (!(await takeLease(sql, source))) return;
  try {
    const { places } = await readJson<{ places: Place[] }>(sql, {
      places: `SELECT code, lat, lon FROM Sites`,
    });
    await store(sql, source, await READERS[source](places));
  } catch (error) {
    const isKnown =
      error instanceof FeedProblem || error instanceof FeedFormatError;
    if (!isKnown) console.error(`${source} refresh failed`, error);
    await sql.execute(
      `UPDATE FeedStatuses SET status = 'failed', checkedAt = SYSUTCDATETIME(),
         message = @message, leaseUntil = NULL WHERE source = @source`,
      {
        source,
        message: isKnown ? error.message : 'Something went wrong on our side.',
      }
    );
  }
}

/** True for the one caller who should fetch now. A failed feed is retried sooner. */
async function takeLease(sql: SqlClient, source: FeedSource): Promise<boolean> {
  try {
    await sql.execute(
      `INSERT INTO FeedStatuses (id, source, status, checkedAt, itemCount)
       SELECT NEWID(), @source, 'failed', '2000-01-01', 0
       WHERE NOT EXISTS (SELECT 1 FROM FeedStatuses WHERE source = @source)`,
      { source }
    );
  } catch (error) {
    if (!isDuplicate(error)) throw error;
  }
  const { rowsAffected } = await sql.execute(
    `UPDATE FeedStatuses SET leaseUntil = DATEADD(second, 45, SYSUTCDATETIME())
     WHERE source = @source
       AND (leaseUntil IS NULL OR leaseUntil < SYSUTCDATETIME())
       AND checkedAt < DATEADD(minute,
         CASE status WHEN 'ok' THEN -10 ELSE -2 END, SYSUTCDATETIME())`,
    { source }
  );
  return rowsAffected === 1;
}

/** Replaces the source's events and its status together. */
async function store(
  sql: SqlClient,
  source: FeedSource,
  { rows, message }: Fetched
): Promise<void> {
  await sql.execute(
    transaction(`
MERGE HazardEvents AS t
USING (SELECT * FROM OPENJSON(@events) WITH (
  [key] NVARCHAR(80), kind NVARCHAR(20), title NVARCHAR(200),
  lat DECIMAL(9,5), lon DECIMAL(9,5), magnitude DECIMAL(4,2), depthKm DECIMAL(7,2),
  windKph INT, alert NVARCHAR(20), startedAt DATETIME2, updatedAt DATETIME2,
  url NVARCHAR(300), outline NVARCHAR(4000), matches NVARCHAR(4000),
  keepOutline BIT)) AS s ON t.[key] = s.[key]
WHEN MATCHED THEN UPDATE SET kind = s.kind, title = s.title, lat = s.lat,
  lon = s.lon, magnitude = s.magnitude, depthKm = s.depthKm, windKph = s.windKph,
  alert = s.alert, startedAt = s.startedAt, updatedAt = s.updatedAt, url = s.url,
  outline = CASE s.keepOutline WHEN 1 THEN t.outline ELSE s.outline END,
  matches = CASE s.keepOutline WHEN 1 THEN t.matches ELSE s.matches END
WHEN NOT MATCHED BY TARGET THEN INSERT
  (id, [key], kind, title, lat, lon, magnitude, depthKm, windKph, alert,
   startedAt, updatedAt, url, outline, matches)
  VALUES (NEWID(), s.[key], s.kind, s.title, s.lat, s.lon, s.magnitude, s.depthKm,
   s.windKph, s.alert, s.startedAt, s.updatedAt, s.url, s.outline, s.matches)
WHEN NOT MATCHED BY SOURCE AND t.[key] LIKE @source + ':%' THEN DELETE;

UPDATE FeedStatuses SET status = 'ok', checkedAt = SYSUTCDATETIME(),
  succeededAt = SYSUTCDATETIME(), itemCount = @count, message = @message,
  leaseUntil = NULL
WHERE source = @source;`),
    {
      source,
      count: rows.length,
      message,
      events: JSON.stringify(
        // The bands are read from the outline again, so they are not stored.
        rows.map(({ hazard, ...rest }) => ({
          ...hazard,
          bands: undefined,
          ...rest,
        }))
      ),
    }
  );
}

async function readUsgs(): Promise<Fetched> {
  const { items, skipped } = parseUsgs(await getJson(USGS_URL, 'USGS'));
  refuseUnreadable('USGS', items.length, skipped);
  // Storing an empty list would delete a week of earthquakes and look calm.
  if (items.length === 0) {
    throw new FeedProblem('USGS sent no earthquakes, which never happens.');
  }
  // After a great earthquake a week can hold more than the screens read. The
  // weakest matter least, and the main shock is older than its aftershocks.
  const kept = [...items]
    .sort((a, b) => b.magnitude! - a.magnitude!)
    .slice(0, MOST_QUAKES);
  return {
    rows: kept.map((hazard) => ({
      hazard,
      outline: null,
      matches: null,
      keepOutline: false,
    })),
    message: joined(
      skippedNote(skipped),
      kept.length < items.length
        ? `The strongest ${kept.length} of ${items.length.toLocaleString('en-US')} earthquakes are kept.`
        : null
    ),
  };
}

async function readGdacs(places: readonly Place[]): Promise<Fetched> {
  const { items, skipped } = parseGdacs(await getJson(GDACS_URL, 'GDACS'));
  refuseUnreadable('GDACS', items.length, skipped);
  let missing = 0;
  const rows = await inTurn(items, 4, async ({ hazard, outlineUrl }) => {
    const plain = { hazard, outline: null, matches: null, keepOutline: false };
    if (!outlineUrl) return plain;
    try {
      const bands = parseGdacsOutline(
        await getJson(outlineUrl, 'GDACS'),
        hazard.kind
      );
      // Without an area nobody can say whether a site is inside it.
      if (bands.length === 0) throw new Error('The outline has no area.');
      // Matched here, against the full outline. The stored one is thinned.
      const matches: Record<string, number> = {};
      for (const { code, lat, lon } of places) {
        const level = bandAt([lon, lat], bands);
        if (level !== null) matches[code] = level;
      }
      return {
        ...plain,
        outline: packBands(bands, OUTLINE_CHARS),
        matches: JSON.stringify(matches),
      };
    } catch (error) {
      console.error(`No outline for ${hazard.key}`, error);
      missing++;
      return { ...plain, keepOutline: true };
    }
  });
  return {
    rows,
    message: joined(
      skippedNote(skipped),
      missing > 0
        ? `${missing} of ${items.length} outlines could not be read, so sites inside them may not be flagged.`
        : null
    ),
  };
}

/** Nothing readable among real records means the format changed. */
function refuseUnreadable(name: string, readable: number, skipped: number): void {
  if (readable === 0 && skipped > 0) {
    throw new FeedProblem(
      `${name} sent ${skipped} records and none could be read.`
    );
  }
}

function joined(...notes: (string | null)[]): string | null {
  return notes.filter(Boolean).join(' ') || null;
}

function skippedNote(skipped: number): string | null {
  return skipped > 0 ? `${skipped} unreadable records were left out.` : null;
}

async function getJson(url: string, name: string): Promise<unknown> {
  let text: string;
  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'supply-chain-monitor/1.0',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new FeedProblem(`${name} answered with error ${response.status}.`);
    }
    text = await response.text();
  } catch (error) {
    if (error instanceof FeedProblem) throw error;
    const isLate = error instanceof Error && error.name === 'TimeoutError';
    throw new FeedProblem(
      isLate
        ? `${name} did not answer within ${TIMEOUT_MS / 1000} seconds.`
        : `${name} could not be reached.`
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new FeedProblem(`${name} sent something that could not be read.`);
  }
}

/** Works through a list a few at a time, keeping the order. */
async function inTurn<T, R>(
  list: readonly T[],
  atOnce: number,
  work: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      results[i] = await work(list[i]);
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return results;
}
