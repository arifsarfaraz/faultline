import { decimal, entity, one, role, text, uuid } from '@microsoft/rayfin-core';

import { Item } from './Item.js';

/** One parent needs this many of the child. */
@entity()
@role('authenticated', 'read')
export class BomLine {
  @uuid() id!: string;
  /** `PARENT>CHILD`, so a pair cannot be listed twice. */
  @text({ max: 30, unique: true }) pair!: string;
  @uuid() parent_id!: string;
  @one(() => Item) parent!: Item;
  @uuid() child_id!: string;
  @one(() => Item) child!: Item;
  @decimal({ precision: 12, scale: 4 }) quantity!: number;
}
