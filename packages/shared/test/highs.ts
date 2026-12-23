import loadHighs from 'highs';

type Highs = Awaited<ReturnType<typeof loadHighs>>;
let loading: Promise<Highs> | undefined;
let uses = 0;

export interface PlainProgram {
  sense: 'max' | 'min';
  objective: Map<string, number>;
  rows: { terms: Map<string, number>; op: '<=' | '=' | '>='; rhs: number }[];
}

/**
 * Solves with HiGHS, an independent open source solver.
 *
 * The module is reloaded now and then because its memory is never released.
 */
export async function solveWithHighs(
  program: PlainProgram
): Promise<{ status: string; value: number }> {
  if (!loading || uses++ > 400) {
    uses = 0;
    loading = loadHighs();
  }
  const highs = await loading;
  const names = new Set<string>(program.objective.keys());
  for (const row of program.rows) for (const k of row.terms.keys()) names.add(k);
  const expression = (terms: Map<string, number>) =>
    [...terms]
      .filter(([, c]) => c !== 0)
      .map(([v, c]) => `${c < 0 ? '-' : '+'} ${number(Math.abs(c))} ${v}`)
      .join(' ') || `0 ${[...names][0]}`;
  const text = [
    program.sense === 'max' ? 'Maximize' : 'Minimize',
    ` obj: ${expression(program.objective)}`,
    'Subject To',
    ...program.rows.map(
      (row, i) => ` r${i}: ${expression(row.terms)} ${row.op} ${number(row.rhs)}`
    ),
    'Bounds',
    ...[...names].map((v) => ` ${v} >= 0`),
    'End',
  ].join('\n');
  const result = highs.solve(text, { presolve: 'on' });
  return { status: result.Status, value: result.ObjectiveValue };
}

/** LP files do not accept exponent notation everywhere, so write it out. */
function number(value: number): string {
  return value.toFixed(12).replace(/\.?0+$/, '') || '0';
}
