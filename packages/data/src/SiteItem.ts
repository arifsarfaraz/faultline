import { decimal, entity, int, one, role, text, uuid } from '@microsoft/rayfin-core';

import { Item } from './Item.js';
import { Site } from './Site.js';

/** A site can make an item. */
@entity()
@role('authenticated', 'read')
export class SiteItem {
  @uuid() id!: string;
  /** `SITE>ITEM`, so a pair cannot be listed twice. */
  @text({ max: 30, unique: true }) pair!: string;
  @uuid() site_id!: string;
  @one(() => Site) site!: Site;
  @uuid() item_id!: string;
  @one(() => Item) item!: Item;
  /** Usual share of the item's supply, 0 to 1. */
  @decimal({ precision: 6, scale: 4 }) share!: number;
  /** Most units a week when pushed. */
  @int({ min: 0 }) weeklyMax!: number;
}
