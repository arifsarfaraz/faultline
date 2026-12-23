import { describe, expect, it } from 'vitest';

import { placeLabels, type LabelWanted, type Need } from './labels';
import { zoomButtons, type Rect } from './view';

const size = { width: 390, height: 500 };
const want = (code: string, x: number, y: number, need: Need): LabelWanted => ({
  code,
  text: `Site number ${code}`,
  x,
  y,
  need,
});
const codes = (wanted: LabelWanted[], marks: { x: number; y: number }[] = wanted) =>
  placeLabels(wanted, marks, size, []).map((label) => label.code);

describe('labels on the chart', () => {
  it('never prints one name over another, however crowded it is', () => {
    const crowd = Array.from({ length: 12 }, (_, i) =>
      want(String(i), 200 + (i % 4) * 4, 250 + Math.floor(i / 4) * 4, 'over-marks')
    );
    const placed = placeLabels(crowd, crowd, size, []);
    expect(placed.length).toBeGreaterThan(2);
    expect(placed.length).toBeLessThan(crowd.length);
    const rects = placed.map(({ text, x, y, anchor }) => {
      const width = text.length * 6.6;
      const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
      return [left, y - 11, left + width, y + 4];
    });
    rects.forEach((a, i) =>
      rects.slice(i + 1).forEach((b) => {
        const isApart = a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
        expect(isApart).toBe(true);
      })
    );
  });

  it('names the chosen site first, whatever is in the way', () => {
    const others = [want('A', 200, 250, 'over-marks'), want('B', 203, 252, 'over-marks')];
    const chosen = want('C', 201, 251, 'always');
    expect(codes([...others, chosen])[0]).toBe('C');
  });

  it('leaves out an ordinary name that would cover a mark nobody named', () => {
    const wall = Array.from({ length: 80 }, (_, i) => ({ x: (i % 10) * 40, y: 200 + Math.floor(i / 10) * 13 }));
    expect(codes([want('A', 200, 250, 'free')], wall)).toEqual([]);
    expect(codes([want('A', 200, 250, 'over-marks')], wall)).toEqual(['A']);
  });

  it('never cuts a name at the edge', () => {
    const corner = [
      want('A', 340, 250, 'over-marks'),
      want('B', 344, 252, 'over-marks'),
      want('C', 348, 254, 'over-marks'),
      want('D', 352, 256, 'over-marks'),
      want('E', 356, 258, 'over-marks'),
      want('F', 360, 260, 'over-marks'),
    ];
    for (const { text, x, anchor } of placeLabels(corner, corner, size, [])) {
      const width = text.length * 6.6;
      const right = anchor === 'start' ? x + width : anchor === 'end' ? x : x + width / 2;
      expect(right).toBeLessThan(size.width);
    }
  });

  it('keeps names out from under the zoom buttons', () => {
    const taken = [zoomButtons(size)];
    const [name] = placeLabels([want('A', 320, 60, 'always')], [], size, taken);
    expect(name.anchor).toBe('end');
  });

  it('writes nothing across a line it is told about', () => {
    const line: Rect = [0, 300, size.width, 340];
    const place = (y: number) =>
      placeLabels([want('A', 200, y, 'free')], [], size, [line])[0];
    expect(place(280).y).toBe(284);
    // Beside its mark the name would touch the line, so it goes above.
    expect(place(294).y).toBe(285);
  });

  it('skips what is off the chart', () => {
    expect(codes([want('A', -5, 100, 'always'), want('B', 100, 700, 'always')])).toEqual([]);
  });
});
