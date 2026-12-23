import { date, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

/**
 * Health of each live hazard feed.
 *
 * Clients may only read it. The refresh function writes it, so the "last
 * checked" times on screen cannot be edited from a browser.
 */
@entity()
@role('authenticated', 'read')
export class FeedStatus {
  @uuid() id!: string;
  @text({ min: 1, max: 20, unique: true }) source!: string;
  @set('ok', 'failed') status!: 'ok' | 'failed';
  @date() checkedAt!: Date;
  @date({ optional: true }) succeededAt?: Date;
  @int({ default: 0 }) itemCount!: number;
  @text({ optional: true, max: 300 }) message?: string;
  /** While set and in the future, one caller is fetching this feed. */
  @date({ optional: true }) leaseUntil?: Date;
}
