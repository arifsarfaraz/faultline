import { memo } from 'react';

import {
  BAND,
  degreeLabel,
  degreeStep,
  stepsBetween,
  toLonLat,
  worldY,
  type Size,
  type View,
} from './view';

/**
 * The graduated border of a printed chart: black and white lengths, each worth
 * the same number of degrees. It doubles as the scale.
 */
export const Frame = memo(function Frame({
  view,
  size,
}: {
  view: View;
  size: Size;
}) {
  const { width, height } = size;
  const step = degreeStep(view.k);
  const half = step / 2;
  const [west, north] = toLonLat(view, 0, 0);
  const [east, south] = toLonLat(view, width, height);
  const x = (lon: number) => Math.min(width, Math.max(0, lon * view.k + view.x));
  const y = (lat: number) =>
    Math.min(height, Math.max(0, worldY(lat) * view.k + view.y));
  const isBlack = (value: number) => Math.round(value / half) % 2 === 0;
  const lons = stepsBetween(west - half, east, half).filter(isBlack);
  const lats = stepsBetween(south - half, north, half).filter(isBlack);

  return (
    <g className="chart-frame" aria-hidden="true">
      {[-BAND, height].map((top) => (
        <g key={top}>
          <rect x={0} y={top} width={width} height={BAND} className="frame-white" />
          {lons.map((lon) => (
            <rect
              key={lon}
              x={x(lon)}
              y={top}
              width={Math.max(0, x(lon + half) - x(lon))}
              height={BAND}
              className="frame-black"
            />
          ))}
        </g>
      ))}
      {[-BAND, width].map((left) => (
        <g key={left}>
          <rect x={left} y={0} width={BAND} height={height} className="frame-white" />
          {lats.map((lat) => (
            <rect
              key={lat}
              x={left}
              y={y(lat + half)}
              width={BAND}
              height={Math.max(0, y(lat) - y(lat + half))}
              className="frame-black"
            />
          ))}
        </g>
      ))}
      <rect
        x={-BAND}
        y={-BAND}
        width={width + BAND * 2}
        height={height + BAND * 2}
        className="frame-line"
      />
      <rect x={0} y={0} width={width} height={height} className="frame-line" />
      {stepsBetween(west, east, step)
        .filter((lon) => x(lon) > 14 && x(lon) < width - 14)
        .map((lon) => (
          <text key={lon} x={x(lon)} y={height + BAND + 13} textAnchor="middle">
            {degreeLabel(lon, 'lon')}
          </text>
        ))}
      {stepsBetween(south, north, step)
        .filter((lat) => y(lat) > 8 && y(lat) < height - 4)
        .map((lat) => (
          <text key={lat} x={-BAND - 5} y={y(lat) + 4} textAnchor="end">
            {degreeLabel(lat, 'lat')}
          </text>
        ))}
    </g>
  );
});
