import { decimal, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

/** A part, or a product that is sold. */
@entity()
@role('authenticated', 'read')
export class Item {
  @uuid() id!: string;
  @text({ min: 2, max: 12, unique: true }) code!: string;
  @text({ min: 1, max: 80 }) name!: string;
  @set('part', 'product') kind!: 'part' | 'product';
  /** Days of normal use held in stock. */
  @decimal({ precision: 9, scale: 2 }) stockDays!: number;
  @decimal({ precision: 14, scale: 4 }) unitCostUsd!: number;
  @int({ default: 0 }) weeklyDemand!: number;
  @decimal({ precision: 14, scale: 2, default: 0 }) unitProfitUsd!: number;
}
