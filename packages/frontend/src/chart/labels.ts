import type { Rect, Size } from './view';

/**
 * How much a label is wanted. `free`: only where nothing is in the way.
 * `over-marks`: may cover a mark. `always`: whatever it covers.
 */
export type Need = 'free' | 'over-marks' | 'always';

export interface LabelWanted {
  code: string;
  text: string;
  /** Position of the mark it belongs to. */
  x: number;
  y: number;
  need: Need;
}

export interface PlacedLabel {
  code: string;
  text: string;
  x: number;
  y: number;
  anchor: 'start' | 'end' | 'middle';
}

const HEIGHT = 15;
const GAP = 10;
const CHARACTER = 6.6;

const OVER_MARK = 1;
/** Half a name, or two on top of each other, is worse than one missing. */
const SPOILED = 100;

const ORDER: Record<Need, number> = { always: 0, 'over-marks': 1, free: 2 };
const LIMIT: Record<Need, number> = {
  always: Infinity,
  'over-marks': SPOILED,
  free: OVER_MARK,
};

/**
 * Puts each label beside its mark, trying other sides when one is taken.
 * Nothing is written over `taken`.
 */
export function placeLabels(
  wanted: readonly LabelWanted[],
  marks: readonly { x: number; y: number }[],
  size: Size,
  taken: readonly Rect[]
): PlacedLabel[] {
  const placed: PlacedLabel[] = [];
  const labels: Rect[] = [...taken];
  const dots: Rect[] = marks.map(({ x, y }) => [x - 6, y - 6, x + 6, y + 6]);
  const ordered = [...wanted].sort((a, b) => ORDER[a.need] - ORDER[b.need]);
  for (const { code, text, x, y, need } of ordered) {
    if (x < 0 || y < 0 || x > size.width || y > size.height) continue;
    const width = text.length * CHARACTER;
    const options: [PlacedLabel['anchor'], number, number][] = [
      ['start', x + GAP, y + 4],
      ['end', x - GAP, y + 4],
      ['start', x + GAP, y - 9],
      ['start', x + GAP, y + 17],
      ['end', x - GAP, y - 9],
      ['end', x - GAP, y + 17],
      ['middle', x, y - 13],
      ['middle', x, y + 23],
    ];
    const spots = options.map(([anchor, tx, ty]) => {
      const left =
        anchor === 'start' ? tx : anchor === 'end' ? tx - width : tx - width / 2;
      const rect: Rect = [left, ty - 11, left + width, ty - 11 + HEIGHT];
      const isInside = rect[0] > 2 && rect[2] < size.width - 2;
      const covers = (others: Rect[]) =>
        others.filter((other) => overlaps(rect, other)).length;
      const cost =
        covers(dots) * OVER_MARK +
        covers(labels) * SPOILED +
        (isInside ? 0 : SPOILED);
      return { anchor, tx, ty, rect, cost };
    });
    const best = spots.reduce((a, b) => (b.cost < a.cost ? b : a));
    if (best.cost >= LIMIT[need]) continue;
    labels.push(best.rect);
    placed.push({ code, text, x: best.tx, y: best.ty, anchor: best.anchor });
  }
  return placed;
}

function overlaps(a: Rect, b: Rect): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
}
