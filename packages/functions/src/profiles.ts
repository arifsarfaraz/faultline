import type { SqlClient } from '@microsoft/fabric-user-data-functions';
import {
  cleanText,
  NAME_MAX,
  type SetNameResult,
} from '@rayfin-app/shared';

import { isDuplicate, readJson } from './db.js';

export interface Me {
  profileId: string;
  displayName: string;
}

/**
 * The caller's profile, made on their first visit.
 *
 * Fabric gives functions an account id but no name, so the name is one people
 * choose themselves. The profile behind it always belongs to one account.
 */
export async function ensureProfile(
  sql: SqlClient,
  accountId: string,
  suggestedName: string | null = null
): Promise<Me> {
  const known = await findProfile(sql, accountId);
  if (known) return known;
  const name = cleanText(suggestedName, NAME_MAX) ?? 'Unnamed colleague';
  try {
    await sql.execute(
      `INSERT INTO Profiles (id, account_id, displayName, createdAt, updatedAt)
       VALUES (NEWID(), @accountId, @name, SYSUTCDATETIME(), SYSUTCDATETIME())`,
      { accountId, name }
    );
  } catch (error) {
    // Two tabs opened at once. The other one made it.
    if (!isDuplicate(error)) throw error;
  }
  return (await findProfile(sql, accountId))!;
}

async function findProfile(
  sql: SqlClient,
  accountId: string
): Promise<Me | null> {
  const { found } = await readJson<{ found: Me[] }>(
    sql,
    {
      found: `SELECT LOWER(CONVERT(NVARCHAR(36), id)) AS profileId, displayName
        FROM Profiles WHERE account_id = @accountId`,
    },
    { accountId }
  );
  return found[0] ?? null;
}

export async function renameProfile(
  sql: SqlClient,
  accountId: string,
  wanted: string
): Promise<SetNameResult> {
  const name = cleanText(wanted, NAME_MAX);
  if (!name) {
    return {
      ok: false,
      code: 'invalid',
      message: `Enter a name of 1 to ${NAME_MAX} characters.`,
    };
  }
  const me = await ensureProfile(sql, accountId, name);
  await sql.execute(
    `UPDATE Profiles SET displayName = @name, updatedAt = SYSUTCDATETIME()
     WHERE id = @id`,
    { id: me.profileId, name }
  );
  return { ok: true, displayName: name };
}
