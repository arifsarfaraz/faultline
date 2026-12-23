import { decodeLine } from '@rayfin-app/shared';

import packed from './land.json';
import { degreeStep, stepsBetween, toLonLat, worldY, type Size, type View } from './view';

/** Printed-chart colours by day, a dimmed bridge display by night. */
const INKS = {
  day: {
    sea: '#f4f9fa',
    shallows: ['#e3f0f5', '#cfe5ee'],
    land: '#f0e6c4',
    coast: '#8b8059',
    grid: 'rgba(70, 105, 120, 0.16)',
  },
  night: {
    sea: '#0b141a',
    shallows: ['#0f212b', '#143040'],
    land: '#2c2b20',
    coast: '#777052',
    grid: 'rgba(150, 185, 200, 0.12)',
  },
};

let land: Path2D | undefined;

/** Every coastline as one path, in the same units as `View`. */
function landPath(): Path2D {
  if (land) return land;
  land = new Path2D();
  for (const text of packed as string[]) {
    decodeLine(text).forEach(([lon, lat], i) => {
      if (i === 0) land!.moveTo(lon, worldY(lat));
      else land!.lineTo(lon, worldY(lat));
    });
    land.closePath();
  }
  return land;
}

/** Sea, shallows along the coast, land and the grid of degrees. */
export function paintChart(
  canvas: HTMLCanvasElement,
  view: View,
  size: Size,
  isDark: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const ink = isDark ? INKS.night : INKS.day;
  const ratio = window.devicePixelRatio || 1;
  const width = Math.round(size.width * ratio);
  const height = Math.round(size.height * ratio);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = ink.sea;
  ctx.fillRect(0, 0, size.width, size.height);

  ctx.setTransform(
    ratio * view.k, 0, 0, ratio * view.k, ratio * view.x, ratio * view.y
  );
  const path = landPath();
  ctx.lineJoin = 'round';
  // Depth bands as on a printed chart. The land covers their inner half.
  const reach = Math.min(1.6, 0.8 + view.k / 60);
  [22, 10].forEach((pixels, i) => {
    ctx.strokeStyle = ink.shallows[i];
    ctx.lineWidth = (pixels * reach) / view.k;
    ctx.stroke(path);
  });
  ctx.fillStyle = ink.land;
  ctx.fill(path, 'evenodd');
  ctx.strokeStyle = ink.coast;
  ctx.lineWidth = 0.7 / view.k;
  ctx.stroke(path);

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const step = degreeStep(view.k);
  const [west, north] = toLonLat(view, 0, 0);
  const [east, south] = toLonLat(view, size.width, size.height);
  ctx.strokeStyle = ink.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const lon of stepsBetween(west, east, step)) {
    const x = Math.round(lon * view.k + view.x) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size.height);
  }
  for (const lat of stepsBetween(south, north, step)) {
    const y = Math.round(worldY(lat) * view.k + view.y) + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(size.width, y);
  }
  ctx.stroke();
}
