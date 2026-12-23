import type {
  SqlClient,
  SqlErrorDetails,
  SqlParameters,
} from '@microsoft/fabric-user-data-functions';

/**
 * Runs one or more SELECTs in a single round trip and returns typed rows.
 *
 * Each becomes one JSON value, which keeps numbers as numbers and is not held
 * to the 1,000-row limit on plain result sets.
 */
export async function readJson<T extends Record<string, unknown[]>>(
  sql: SqlClient,
  selects: { [K in keyof T]: string },
  params: SqlParameters = {}
): Promise<T> {
  const names = Object.keys(selects) as (keyof T & string)[];
  const columns = names.map(
    (name) =>
      `CAST((${selects[name]} FOR JSON PATH, INCLUDE_NULL_VALUES) AS NVARCHAR(MAX)) AS [${name}]`
  );
  const { rows } = await sql.query(`SELECT ${columns.join(',\n')}`, params);
  const values = names.map((name, i) => {
    const value = rows[0]?.[i];
    const list = typeof value === 'string' ? JSON.parse(value) : (value ?? []);
    return [name, list] as const;
  });
  return Object.fromEntries(values) as T;
}

/** The first value of the first row. */
export async function readValue(
  sql: SqlClient,
  statement: string,
  params: SqlParameters = {}
): Promise<unknown> {
  const { rows } = await sql.query(statement, params);
  return rows[0]?.[0] ?? null;
}

/**
 * Wraps statements so that all of them happen or none do.
 *
 * XACT_ABORT rolls back on any error, including a lost connection.
 */
export function transaction(statements: string): string {
  return `SET NOCOUNT ON; SET XACT_ABORT ON;
BEGIN TRANSACTION;
${statements}
COMMIT TRANSACTION;`;
}

export function isDuplicate(error: unknown): boolean {
  return (error as SqlErrorDetails).code === 'SqlUniqueConstraintViolation';
}

/** SQL Server drops the zone. Everything stored is UTC, so put it back. */
export function utc(value: string): string {
  const hasZone = /(z|[+-]\d\d:\d\d)$/i.test(value);
  return new Date(hasZone ? value : `${value}Z`).toISOString();
}
