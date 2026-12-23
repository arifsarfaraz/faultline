import {
  INTENSITY_RANGE,
  numeral,
  radiusForIntensity,
  type Hazard,
} from '@rayfin-app/shared';
import { useMemo } from 'react';

import { pixels, toScreen, worldY, type View } from './view';

const LEVELS = [5, 6, 7, 8];

/** One event drawn in full: how far it was felt, or the area it covers. */
export function EventMark({
  hazard,
  view,
  onShow,
  onHide,
}: {
  hazard: Hazard;
  view: View;
  onShow: () => void;
  onHide: () => void;
}) {
  const [x, y] = toScreen(view, [hazard.lon, hazard.lat]);
  return (
    <g className="event" aria-hidden="true">
      {hazard.kind === 'quake' ? (
        <QuakeRings key={hazard.key} hazard={hazard} view={view} />
      ) : (
        <Areas hazard={hazard} view={view} />
      )}
      <path d={`M${x - 6} ${y}h12M${x} ${y - 6}v12`} className="event-centre" />
      <circle
        cx={x}
        cy={y}
        r={14}
        className="event-target"
        onPointerEnter={onShow}
        onPointerLeave={onHide}
      />
    </g>
  );
}

function QuakeRings({ hazard, view }: { hazard: Hazard; view: View }) {
  const { magnitude, depthKm, lat, lon } = hazard;
  const [x, y] = toScreen(view, [lon, lat]);
  const isScored =
    magnitude !== null && magnitude <= INTENSITY_RANGE.maxMagnitude;
  const rings = useMemo(
    () =>
      isScored
        ? LEVELS.flatMap((level) => {
            const km = radiusForIntensity(magnitude, depthKm ?? 10, level);
            return km ? [{ level, km }] : [];
          })
        : [],
    [isScored, magnitude, depthKm]
  );
  return (
    <>
      {rings.map(({ level, km }) => {
        const r = pixels(view, km, lat);
        return (
          <g key={level}>
            <circle cx={x} cy={y} r={r} className="event-ring" />
            {r > 18 && (
              <text x={x} y={y - r - 3} textAnchor="middle" className="event-label">
                {numeral(level)}
              </text>
            )}
          </g>
        );
      })}
      {rings.length > 0 && (
        <circle
          cx={x}
          cy={y}
          r={pixels(view, rings[0].km, lat)}
          className="event-front"
        />
      )}
    </>
  );
}

function Areas({ hazard, view }: { hazard: Hazard; view: View }) {
  const areas = useMemo(
    () =>
      hazard.bands.map(({ level, polygons }) => ({
        level,
        path: polygons
          .flat()
          .map(
            (ring) =>
              `M${ring.map(([lon, lat]) => `${lon.toFixed(3)} ${worldY(lat).toFixed(3)}`).join('L')}Z`
          )
          .join(''),
      })),
    [hazard]
  );
  const [x, y] = toScreen(view, [hazard.lon, hazard.lat]);
  return (
    <>
      <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
        {areas.map(({ level, path }) => (
          <path key={level} d={path} className="event-area" />
        ))}
      </g>
      {areas.length === 0 && (
        <circle cx={x} cy={y} r={14} className="event-ring" />
      )}
    </>
  );
}
