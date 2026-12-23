/**
 * Shaking at a site from an earthquake.
 *
 * Allen, Wald and Worden (2012), "Intensity attenuation for active crustal
 * regions", Journal of Seismology 16:409-433, hypocentral distance form. Gives
 * Modified Mercalli intensity and its spread. The authors fitted it to
 * magnitudes 5.0 to 7.9 within 300 km.
 */
export const INTENSITY_RANGE = {
  minMagnitude: 5,
  maxMagnitude: 7.9,
  maxDistanceKm: 300,
} as const;

export interface Shaking {
  /** Modified Mercalli intensity, 1 to 10. */
  mmi: number;
  /** One standard deviation, in intensity units. */
  sigma: number;
}

/** `distanceKm` runs from the site to the point where the rupture began. */
export function shakingAt(magnitude: number, distanceKm: number): Shaking {
  const r = Math.max(distanceKm, 0.1);
  const rm = -0.209 + 2.042 * Math.exp(magnitude - 5);
  let mmi = 2.085 + 1.428 * magnitude - 1.402 * Math.log(Math.hypot(r, rm));
  if (r > 50) mmi += 0.078 * Math.log(r / 50);
  return {
    mmi: Math.min(10, Math.max(1, mmi)),
    sigma: 0.82 + 0.37 / (1 + (r / 22.9) ** 2),
  };
}

/** Distance to the rupture point, given distance along the ground and depth. */
export function hypocentralKm(surfaceKm: number, depthKm: number): number {
  return Math.hypot(surfaceKm, Math.max(0, depthKm));
}

export function isInIntensityRange(
  magnitude: number,
  distanceKm: number
): boolean {
  return (
    magnitude >= INTENSITY_RANGE.minMagnitude &&
    magnitude <= INTENSITY_RANGE.maxMagnitude &&
    distanceKm <= INTENSITY_RANGE.maxDistanceKm
  );
}

/** Ground distance at which shaking falls to `mmi`, or null if it never does. */
export function radiusForIntensity(
  magnitude: number,
  depthKm: number,
  mmi: number
): number | null {
  const at = (km: number) =>
    shakingAt(magnitude, hypocentralKm(km, depthKm)).mmi;
  if (at(0) < mmi) return null;
  let low = 0;
  let high = 1000;
  if (at(high) >= mmi) return high;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (at(middle) >= mmi) low = middle;
    else high = middle;
  }
  return low;
}

const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** Intensity as the Roman numeral people use for it. */
export function numeral(mmi: number): string {
  return NUMERALS[Math.min(10, Math.max(1, Math.round(mmi))) - 1];
}
