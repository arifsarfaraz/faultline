import {
  boolean,
  date,
  decimal,
  entity,
  int,
  role,
  set,
  text,
  uuid,
} from '@microsoft/rayfin-core';

/**
 * One site hit by one event, and what we are doing about it.
 *
 * Written only by server functions, which work out the numbers from stored data
 * and stamp the person and time. The event is copied here because the feed will
 * drop it long before the incident closes.
 */
@entity()
@role('authenticated', 'read')
export class Incident {
  @uuid() id!: string;
  /**
   * `live|event|site` or `drill|event|site`. Unique, so two people cannot open
   * the same incident. Closing adds the incident's id, which frees the key.
   */
  @text({ max: 200, unique: true }) key!: string;
  @boolean({ default: false }) isDrill!: boolean;

  @text({ max: 80 }) hazardKey!: string;
  @set('quake', 'cyclone', 'flood', 'volcano') hazardKind!:
    | 'quake'
    | 'cyclone'
    | 'flood'
    | 'volcano';
  @text({ max: 200 }) hazardTitle!: string;
  @date() hazardAt!: Date;
  @text({ max: 300 }) hazardUrl!: string;
  @decimal({ precision: 9, scale: 5 }) hazardLat!: number;
  @decimal({ precision: 9, scale: 5 }) hazardLon!: number;
  @decimal({ optional: true, precision: 4, scale: 2 }) magnitude?: number;
  @decimal({ optional: true, precision: 7, scale: 2 }) depthKm?: number;

  @text({ max: 12 }) siteCode!: string;
  @text({ max: 80 }) siteName!: string;
  @decimal({ precision: 9, scale: 2 }) distanceKm!: number;
  @decimal({ optional: true, precision: 4, scale: 2 }) mmi?: number;
  @int({ optional: true }) band?: number;

  /** Estimate when opened. Empty when only the site could know. */
  @decimal({ optional: true, precision: 8, scale: 2 }) daysLow?: number;
  @decimal({ optional: true, precision: 8, scale: 2 }) daysLikely?: number;
  @decimal({ optional: true, precision: 8, scale: 2 }) daysHigh?: number;
  @decimal({ optional: true, precision: 16, scale: 2 }) lossLowUsd?: number;
  @decimal({ optional: true, precision: 16, scale: 2 }) lossLikelyUsd?: number;
  @decimal({ optional: true, precision: 16, scale: 2 }) lossHighUsd?: number;
  /** What the site told us, and the loss that follows from it. */
  @decimal({ optional: true, precision: 8, scale: 2 }) daysConfirmed?: number;
  @decimal({ optional: true, precision: 16, scale: 2 }) lossConfirmedUsd?: number;
  /** When it told us. The answer covers what had happened by then, no more. */
  @date({ optional: true }) confirmedAt?: Date;
  /** Days every sale can still be met, and the last day to act for free. */
  @decimal({ optional: true, precision: 8, scale: 2 }) coverDays?: number;
  @decimal({ optional: true, precision: 8, scale: 2 }) decideByDay?: number;
  /** Loss if nobody acts until stock runs out. */
  @decimal({ optional: true, precision: 16, scale: 2 }) lossIfWaitUsd?: number;

  @set('open', 'contacted', 'confirmed', 'closed') status!:
    | 'open'
    | 'contacted'
    | 'confirmed'
    | 'closed';
  @uuid({ optional: true }) ownerProfileId?: string;
  @text({ optional: true, max: 80 }) ownerName?: string;
  /** Goes up with every change, so a stale edit is caught. */
  @int({ default: 1 }) version!: number;
  @date() openedAt!: Date;
  @date() updatedAt!: Date;
  @date({ optional: true }) closedAt?: Date;
}
