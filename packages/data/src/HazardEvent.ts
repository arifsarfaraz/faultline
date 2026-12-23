import { date, decimal, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

/**
 * A hazard that is current in one of the live feeds.
 *
 * Rows go when the feed drops them, so nothing may point here. Incidents copy
 * what they need instead.
 */
@entity()
@role('authenticated', 'read')
export class HazardEvent {
  @uuid() id!: string;
  /** Source and its own id, such as `usgs:us7000m9g4`. */
  @text({ min: 3, max: 80, unique: true }) key!: string;
  @set('quake', 'cyclone', 'flood', 'volcano') kind!:
    | 'quake'
    | 'cyclone'
    | 'flood'
    | 'volcano';
  @text({ max: 200 }) title!: string;
  @decimal({ precision: 9, scale: 5 }) lat!: number;
  @decimal({ precision: 9, scale: 5 }) lon!: number;
  @decimal({ optional: true, precision: 4, scale: 2 }) magnitude?: number;
  @decimal({ optional: true, precision: 7, scale: 2 }) depthKm?: number;
  @int({ optional: true }) windKph?: number;
  @set({ optional: true }, 'green', 'orange', 'red') alert?:
    | 'green'
    | 'orange'
    | 'red';
  @date() startedAt!: Date;
  @date() updatedAt!: Date;
  @text({ max: 300 }) url!: string;
  /** Outline thinned for drawing only. */
  @text({ optional: true, max: 4000 }) outline?: string;
  /** Sites found inside the full outline, with the band, as JSON. */
  @text({ optional: true, max: 4000 }) matches?: string;
}
