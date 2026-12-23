import { describe, expect, it } from 'vitest';

import { solve, type LinearProgram } from '../src/engine/simplex.js';
import { solveWithHighs } from './highs.js';
import { CASES, seeded, type Random } from './random.js';

const dense = (objective: number[], a: number[][], b: number[]): LinearProgram => ({
  objective,
  rows: a.map((row, i) => ({
    terms: row.map((c, j) => [j, c] as const).filter(([, c]) => c !== 0),
    limit: b[i],
  })),
});

describe('the solver', () => {
  it('solves a textbook problem and prices its limits', () => {
    // Hillier and Lieberman, Wyndor Glass: 36 at (2, 6), prices 0, 1.5 and 1.
    const s = solve(dense([3, 5], [[1, 0], [0, 2], [3, 2]], [4, 12, 18]));
    if (s.status !== 'optimal') throw new Error(s.status);
    expect(s.value).toBeCloseTo(36, 9);
    expect([...s.x]).toEqual([expect.closeTo(2, 9), expect.closeTo(6, 9)]);
    expect([...s.prices]).toEqual([
      expect.closeTo(0, 9),
      expect.closeTo(1.5, 9),
      expect.closeTo(1, 9),
    ]);
  });

  it('does not cycle on the classic example that makes simple rules loop', () => {
    // Beale (1955).
    const s = solve(
      dense(
        [0.75, -150, 0.02, -6],
        [[0.25, -60, -0.04, 9], [0.5, -90, -0.02, 3], [0, 0, 1, 0]],
        [0, 0, 1]
      )
    );
    if (s.status !== 'optimal') throw new Error(s.status);
    expect(s.value).toBeCloseTo(0.05, 9);
  });

  it('gets out of a loop that the fast rule cannot leave', async () => {
    // Found by searching 14 million small problems with the safe rule off: it is
    // the one that never finished.
    const program = dense(
      [-10, 3, 4, -9, -9],
      [
        [-2, -1, 10, -9, 8],
        [8, -9, 9, 10, 12],
        [7, 1, 8, -4, -2],
        [1, 1, 1, 1, 1],
      ],
      [0, 0, 0, 1]
    );
    const s = solve(program);
    if (s.status !== 'optimal') throw new Error(s.status);
    expect(s.value).toBeCloseTo(0.6, 9);
  });

  it('finds a start when zero is not allowed', () => {
    // x + y >= 2, x <= 3, y <= 3, maximise -x - 2y: best is x = 2, y = 0.
    const s = solve(dense([-1, -2], [[-1, -1], [1, 0], [0, 1]], [-2, 3, 3]));
    if (s.status !== 'optimal') throw new Error(s.status);
    expect(s.value).toBeCloseTo(-2, 9);
  });

  it('says so when there is no answer', () => {
    expect(solve(dense([1], [[1], [-1]], [1, -2])).status).toBe('infeasible');
    expect(solve(dense([1, 0], [[0, 1]], [1])).status).toBe('unbounded');
    expect(solve({ objective: [], rows: [{ terms: [], limit: -1 }] }).status).toBe(
      'infeasible'
    );
  });

  it(`agrees with HiGHS on ${CASES} random problems`, async () => {
    const seen = { optimal: 0, infeasible: 0, unbounded: 0 };
    for (let seed = 1; seed <= CASES; seed++) {
      const program = randomProgram(seeded(seed));
      const ours = solve(program);
      const theirs = await solveWithHighs({
        sense: 'max',
        objective: new Map(program.objective.map((c, j) => [`x${j}`, c])),
        rows: program.rows.map((row) => ({
          terms: new Map(row.terms.map(([j, c]) => [`x${j}`, c])),
          op: '<=' as const,
          rhs: row.limit,
        })),
      });
      seen[ours.status]++;
      if (ours.status === 'optimal') {
        expect(theirs.status, `seed ${seed}`).toBe('Optimal');
        expect(
          Math.abs(ours.value - theirs.value) / (1 + Math.abs(theirs.value)),
          `seed ${seed}`
        ).toBeLessThan(1e-6);
      } else if (ours.status === 'infeasible') {
        expect(theirs.status, `seed ${seed}`).toMatch(/infeasible/i);
      } else {
        expect(theirs.status, `seed ${seed}`).toMatch(/unbounded/i);
      }
    }
    // The generator must exercise every outcome, or this proves little.
    expect(seen.optimal).toBeGreaterThan(CASES * 0.3);
    expect(seen.infeasible).toBeGreaterThan(0);
    expect(seen.unbounded).toBeGreaterThan(0);
  });
});

/** Whole-number coefficients with many zero limits, to force ties. */
function randomProgram(r: Random): LinearProgram {
  const n = r.whole(1, 9);
  const m = r.whole(1, 12);
  const density = r.between(0.3, 0.9);
  const objective = Array.from({ length: n }, () => r.whole(-4, 9));
  const rows = Array.from({ length: m }, () => ({
    terms: Array.from({ length: n }, (_, j) => [j, r.whole(-4, 9)] as const).filter(
      ([, c]) => c !== 0 && r.chance(density)
    ),
    limit: r.chance(0.35) ? 0 : r.whole(-6, 40),
  }));
  return { objective, rows };
}
