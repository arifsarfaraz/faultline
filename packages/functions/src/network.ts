import type { SqlClient } from '@microsoft/fabric-user-data-functions';
import {
  networkFromRecords,
  sampleNetwork,
  type IndexedNetwork,
  type NetworkRecords,
} from '@rayfin-app/shared';

import { readJson, transaction } from './db.js';

export async function readNetwork(sql: SqlClient): Promise<IndexedNetwork> {
  const records = await readJson<{
    [K in keyof NetworkRecords]: NetworkRecords[K][number][];
  }>(sql, {
    sites: `SELECT id, code, name, place, country, lat, lon, kind, recoverDays, weeklyLimit FROM Sites ORDER BY code`,
    items: `SELECT id, code, name, kind, stockDays, unitCostUsd, weeklyDemand, unitProfitUsd FROM Items ORDER BY code`,
    bom: `SELECT id, pair, parent_id, child_id, quantity FROM BomLines ORDER BY pair`,
    siteItems: `SELECT id, pair, site_id, item_id, share, weeklyMax FROM SiteItems ORDER BY pair`,
  });
  return networkFromRecords(records);
}

let loaded: Promise<void> | null = null;

/**
 * Puts the sample company in the database, once per start of this service.
 *
 * The code owns the sample, so a new release brings its changes along. Rows keep
 * their ids, and a lock stops two starts from writing at the same time.
 */
export function ensureNetwork(sql: SqlClient): Promise<void> {
  loaded ??= loadSample(sql).catch((error) => {
    loaded = null;
    throw error;
  });
  return loaded;
}

async function loadSample(sql: SqlClient): Promise<void> {
  const { sites, items, bom, siteItems } = sampleNetwork();
  await sql.execute(
    transaction(`
EXEC sp_getapplock @Resource = N'faultline-network', @LockMode = N'Exclusive',
  @LockOwner = N'Transaction', @LockTimeout = 20000;

MERGE Sites AS t
USING (SELECT * FROM OPENJSON(@sites) WITH (
  code NVARCHAR(12), name NVARCHAR(80), place NVARCHAR(80), country NVARCHAR(60),
  lat DECIMAL(9,5), lon DECIMAL(9,5), kind NVARCHAR(20), recoverDays INT,
  weeklyLimit INT)) AS s ON t.code = s.code
WHEN MATCHED THEN UPDATE SET name = s.name, place = s.place, country = s.country,
  lat = s.lat, lon = s.lon, kind = s.kind, recoverDays = s.recoverDays,
  weeklyLimit = s.weeklyLimit
WHEN NOT MATCHED THEN INSERT
  (id, code, name, place, country, lat, lon, kind, recoverDays, weeklyLimit)
  VALUES (NEWID(), s.code, s.name, s.place, s.country, s.lat, s.lon, s.kind,
    s.recoverDays, s.weeklyLimit);

MERGE Items AS t
USING (SELECT * FROM OPENJSON(@items) WITH (
  code NVARCHAR(12), name NVARCHAR(80), kind NVARCHAR(20), stockDays DECIMAL(9,2),
  unitCostUsd DECIMAL(14,4), weeklyDemand INT, unitProfitUsd DECIMAL(14,2))) AS s
  ON t.code = s.code
WHEN MATCHED THEN UPDATE SET name = s.name, kind = s.kind, stockDays = s.stockDays,
  unitCostUsd = s.unitCostUsd, weeklyDemand = s.weeklyDemand,
  unitProfitUsd = s.unitProfitUsd
WHEN NOT MATCHED THEN INSERT
  (id, code, name, kind, stockDays, unitCostUsd, weeklyDemand, unitProfitUsd)
  VALUES (NEWID(), s.code, s.name, s.kind, s.stockDays, s.unitCostUsd,
    s.weeklyDemand, s.unitProfitUsd);

MERGE BomLines AS t
USING (
  SELECT CONCAT(j.parent, '>', j.child) AS pair, p.id AS parent_id,
    c.id AS child_id, j.quantity
  FROM OPENJSON(@bom) WITH (
    parent NVARCHAR(12), child NVARCHAR(12), quantity DECIMAL(12,4)) AS j
  JOIN Items AS p ON p.code = j.parent
  JOIN Items AS c ON c.code = j.child) AS s ON t.pair = s.pair
WHEN MATCHED THEN UPDATE SET quantity = s.quantity
WHEN NOT MATCHED BY TARGET THEN INSERT (id, pair, parent_id, child_id, quantity)
  VALUES (NEWID(), s.pair, s.parent_id, s.child_id, s.quantity)
WHEN NOT MATCHED BY SOURCE THEN DELETE;

MERGE SiteItems AS t
USING (
  SELECT CONCAT(j.site, '>', j.item) AS pair, p.id AS site_id, i.id AS item_id,
    j.share, j.weeklyMax
  FROM OPENJSON(@siteItems) WITH (
    site NVARCHAR(12), item NVARCHAR(12), share DECIMAL(6,4), weeklyMax INT) AS j
  JOIN Sites AS p ON p.code = j.site
  JOIN Items AS i ON i.code = j.item) AS s ON t.pair = s.pair
WHEN MATCHED THEN UPDATE SET share = s.share, weeklyMax = s.weeklyMax
WHEN NOT MATCHED BY TARGET THEN INSERT (id, pair, site_id, item_id, share, weeklyMax)
  VALUES (NEWID(), s.pair, s.site_id, s.item_id, s.share, s.weeklyMax)
WHEN NOT MATCHED BY SOURCE THEN DELETE;

DELETE FROM Sites WHERE code NOT IN
  (SELECT code FROM OPENJSON(@sites) WITH (code NVARCHAR(12)));
DELETE FROM Items WHERE code NOT IN
  (SELECT code FROM OPENJSON(@items) WITH (code NVARCHAR(12)));`),
    {
      sites: JSON.stringify(sites),
      items: JSON.stringify(items),
      bom: JSON.stringify(bom),
      siteItems: JSON.stringify(siteItems),
    }
  );
}
