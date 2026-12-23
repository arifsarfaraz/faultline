/**
 * A small linear program solver.
 *
 * Solves: maximise c.x subject to A x <= b and x >= 0.
 *
 * It uses the two-phase simplex method on a condensed tableau. Before an answer
 * is returned it is checked against its own dual: a feasible plan and a feasible
 * set of prices that agree on the total prove each other optimal. A wrong answer
 * is therefore an error, never a number on screen.
 */
export interface LinearProgram {
  /** Value of one unit of each variable. */
  objective: readonly number[];
  rows: readonly LinearRow[];
}

export interface LinearRow {
  /** Pairs of variable index and coefficient. Absent variables count as zero. */
  terms: readonly (readonly [variable: number, coefficient: number])[];
  limit: number;
}

export type Solution =
  | {
      status: 'optimal';
      value: number;
      x: Float64Array;
      /** Gain in the objective from one more unit of each row's limit. */
      prices: Float64Array;
      pivots: number;
    }
  | { status: 'unbounded' }
  | { status: 'infeasible' };

export class SolverError extends Error {
  override name = 'SolverError';
}

const EPS = 1e-9;
/** What is left where two equal numbers cancelled. */
const NOISE = 1e-13;
/** Steps without progress before switching to the rule that cannot cycle. */
const STALL_LIMIT = 40;

export function solve(program: LinearProgram): Solution {
  const n = program.objective.length;
  const m = program.rows.length;
  if (n === 0) {
    return program.rows.some((row) => row.limit < -EPS)
      ? { status: 'infeasible' }
      : {
          status: 'optimal',
          value: 0,
          x: new Float64Array(0),
          prices: new Float64Array(m),
          pivots: 0,
        };
  }

  const table = new Tableau(program);
  if (table.mostNegativeLimit() !== -1 && !table.findFeasibleStart()) {
    return { status: 'infeasible' };
  }
  if (table.optimise() === 'unbounded') return { status: 'unbounded' };

  const x = table.primal();
  const prices = table.dual();
  let value = 0;
  for (let j = 0; j < n; j++) value += program.objective[j] * x[j];
  certify(program, x, prices, value);
  return { status: 'optimal', value, x, prices, pivots: table.pivots };
}

/**
 * Variables are numbered 0..n-1, slacks n..n+m-1. Row m of the table is the
 * objective and column `width - 1` holds the limits.
 */
class Tableau {
  pivots = 0;
  private readonly n: number;
  private readonly m: number;
  private width: number;
  private cells: Float64Array;
  private readonly basic: Int32Array;
  private readonly nonbasic: Int32Array;
  /** The pivot row without its zeros. */
  private readonly filled: Int32Array;
  private readonly values: Float64Array;

  constructor(private readonly program: LinearProgram) {
    this.n = program.objective.length;
    this.m = program.rows.length;
    // One spare column for the artificial variable of the first phase.
    this.width = this.n + 2;
    this.cells = new Float64Array((this.m + 1) * this.width);
    this.basic = new Int32Array(this.m);
    this.nonbasic = new Int32Array(this.n + 1);
    this.filled = new Int32Array(this.width);
    this.values = new Float64Array(this.width);
    for (let j = 0; j < this.n; j++) this.nonbasic[j] = j;
    this.nonbasic[this.n] = -1;
    program.rows.forEach((row, i) => {
      this.basic[i] = this.n + i;
      const at = i * this.width;
      for (const [variable, coefficient] of row.terms) {
        this.cells[at + variable] += coefficient;
      }
      this.cells[at + this.width - 1] = row.limit;
    });
    this.setObjective(program.objective);
  }

  mostNegativeLimit(): number {
    let at = -1;
    let worst = -EPS;
    for (let i = 0; i < this.m; i++) {
      const limit = this.cells[i * this.width + this.width - 1];
      if (limit < worst) {
        worst = limit;
        at = i;
      }
    }
    return at;
  }

  /** Phase one: shrink an artificial variable to zero, or prove it cannot be. */
  findFeasibleStart(): boolean {
    const artificial = this.n;
    const objective = this.m * this.width;
    for (let i = 0; i < this.m; i++) {
      this.cells[i * this.width + artificial] = -1;
    }
    this.cells.fill(0, objective, objective + this.width);
    this.cells[objective + artificial] = 1;
    this.pivot(this.mostNegativeLimit(), artificial);
    this.optimise();
    if (this.cells[objective + this.width - 1] < -1e-7) return false;

    const row = this.basic.indexOf(-1);
    if (row !== -1) {
      // The artificial variable is basic at zero. Swap it for any other.
      let column = -1;
      let largest = EPS;
      for (let j = 0; j <= this.n; j++) {
        const size = Math.abs(this.cells[row * this.width + j]);
        if (size > largest) {
          largest = size;
          column = j;
        }
      }
      if (column === -1) {
        throw new SolverError('The first phase left a row it could not clear.');
      }
      this.pivot(row, column);
    }
    const column = this.nonbasic.indexOf(-1);
    for (let i = 0; i <= this.m; i++) this.cells[i * this.width + column] = 0;
    this.restoreObjective();
    return true;
  }

  optimise(): 'optimal' | 'unbounded' {
    const { m, width, cells } = this;
    const limitColumn = width - 1;
    const objective = m * width;
    const cap = 200 + 60 * (m + this.n);
    let stalled = 0;
    for (let step = 0; step < cap; step++) {
      const safe = stalled > STALL_LIMIT;

      let column = -1;
      let best = -EPS;
      for (let j = 0; j < limitColumn; j++) {
        const rate = cells[objective + j];
        if (rate >= -EPS || this.isRetired(j)) continue;
        if (safe) {
          // Bland's rule: always the lowest numbered variable. Cannot cycle.
          if (column === -1 || this.nonbasic[j] < this.nonbasic[column]) {
            column = j;
          }
        } else if (rate < best) {
          best = rate;
          column = j;
        }
      }
      if (column === -1) return 'optimal';

      let row = -1;
      let ratio = Infinity;
      for (let i = 0; i < m; i++) {
        const at = i * width;
        const size = cells[at + column];
        if (size <= EPS) continue;
        const candidate = Math.max(0, cells[at + limitColumn]) / size;
        if (row === -1 || candidate < ratio - 1e-12) {
          ratio = candidate;
          row = i;
        } else if (candidate <= ratio + 1e-12) {
          const better = safe
            ? this.basic[i] < this.basic[row]
            : size > cells[row * width + column];
          if (better) {
            ratio = Math.min(ratio, candidate);
            row = i;
          }
        }
      }
      if (row === -1) return 'unbounded';

      stalled = ratio > 1e-12 ? 0 : stalled + 1;
      this.pivot(row, column);
    }
    throw new SolverError(`The solver did not settle in ${cap} steps.`);
  }

  primal(): Float64Array {
    const x = new Float64Array(this.n);
    for (let i = 0; i < this.m; i++) {
      const variable = this.basic[i];
      if (variable >= 0 && variable < this.n) {
        x[variable] = Math.max(0, this.cells[i * this.width + this.width - 1]);
      }
    }
    return x;
  }

  dual(): Float64Array {
    const prices = new Float64Array(this.m);
    for (let j = 0; j < this.width - 1; j++) {
      const slack = this.nonbasic[j] - this.n;
      if (slack >= 0) {
        prices[slack] = Math.max(0, this.cells[this.m * this.width + j]);
      }
    }
    return prices;
  }

  /** The artificial column stays in the table but must never re-enter. */
  private isRetired(column: number): boolean {
    return this.nonbasic[column] === -1;
  }

  private setObjective(values: readonly number[]): void {
    const objective = this.m * this.width;
    this.cells.fill(0, objective, objective + this.width);
    for (let j = 0; j < this.n; j++) this.cells[objective + j] = -values[j];
  }

  /** Rewrites the real objective in terms of the variables now in play. */
  private restoreObjective(): void {
    const { width, cells, n, m } = this;
    const objective = m * width;
    const values = this.program.objective;
    cells.fill(0, objective, objective + width);
    for (let j = 0; j < width - 1; j++) {
      const variable = this.nonbasic[j];
      if (variable >= 0 && variable < n) cells[objective + j] -= values[variable];
    }
    for (let i = 0; i < m; i++) {
      const variable = this.basic[i];
      if (variable < 0 || variable >= n || values[variable] === 0) continue;
      for (let j = 0; j < width; j++) {
        cells[objective + j] += values[variable] * cells[i * width + j];
      }
    }
  }

  private pivot(row: number, column: number): void {
    const { width, cells, filled, values } = this;
    const at = row * width;
    const p = cells[at + column];
    if (Math.abs(p) < EPS) throw new SolverError('The solver met a zero pivot.');
    // Most of the row is zero, and zeros change nothing in the rows below.
    let count = 0;
    for (let j = 0; j < width; j++) {
      if (j === column || cells[at + j] === 0) continue;
      const value = cells[at + j] / p;
      cells[at + j] = Math.abs(value) < NOISE ? 0 : value;
      if (cells[at + j] === 0) continue;
      filled[count] = j;
      values[count++] = value;
    }
    for (let i = 0; i <= this.m; i++) {
      if (i === row) continue;
      const other = i * width;
      const factor = cells[other + column];
      if (factor === 0) continue;
      for (let k = 0; k < count; k++) {
        cells[other + filled[k]] -= factor * values[k];
      }
      cells[other + column] = -factor / p;
      const limit = other + width - 1;
      if (i < this.m && cells[limit] < 0 && cells[limit] > -1e-11) {
        cells[limit] = 0;
      }
    }
    cells[at + column] = 1 / p;
    const leaving = this.basic[row];
    this.basic[row] = this.nonbasic[column];
    this.nonbasic[column] = leaving;
    this.pivots++;
  }
}

/** Throws unless the plan and the prices prove each other optimal. */
function certify(
  program: LinearProgram,
  x: Float64Array,
  prices: Float64Array,
  value: number
): void {
  const reduced = Float64Array.from(program.objective);
  let priced = 0;
  let size = 1 + Math.abs(value);
  program.rows.forEach((row, i) => {
    let used = 0;
    let scale = 1 + Math.abs(row.limit);
    for (const [variable, coefficient] of row.terms) {
      const amount = coefficient * x[variable];
      used += amount;
      scale = Math.max(scale, Math.abs(amount));
      reduced[variable] -= coefficient * prices[i];
    }
    if (used - row.limit > 1e-6 * scale) {
      throw new SolverError(`The plan breaks limit ${i}.`);
    }
    priced += prices[i] * row.limit;
    size = Math.max(size, Math.abs(prices[i] * row.limit));
  });
  for (let j = 0; j < reduced.length; j++) {
    if (reduced[j] > 1e-6 * (1 + Math.abs(program.objective[j]))) {
      throw new SolverError(`The prices do not cover variable ${j}.`);
    }
  }
  if (Math.abs(priced - value) > 1e-6 * size) {
    throw new SolverError('The plan and the prices disagree on the total.');
  }
}
