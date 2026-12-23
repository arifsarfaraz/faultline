import { decimal, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';

/** A place that makes something: a supplier or one of our own plants. */
@entity()
@role('authenticated', 'read')
export class Site {
  @uuid() id!: string;
  @text({ min: 2, max: 12, unique: true }) code!: string;
  @text({ min: 1, max: 80 }) name!: string;
  @text({ max: 80 }) place!: string;
  @text({ max: 60 }) country!: string;
  @decimal({ precision: 9, scale: 5 }) lat!: number;
  @decimal({ precision: 9, scale: 5 }) lon!: number;
  @set('supplier', 'plant') kind!: 'supplier' | 'plant';
  /** Days to full output after a complete stop. */
  @int({ min: 1 }) recoverDays!: number;
  /** Most finished products a week, all together. Plants only. */
  @int({ optional: true }) weeklyLimit?: number;
}
