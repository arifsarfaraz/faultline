import { date, decimal, entity, role, set, text, uuid } from '@microsoft/rayfin-core';

/**
 * A saved what-if, private to the person who saved it.
 *
 * The database enforces that, not the screen: nobody else's rows are ever
 * returned. To show one to a colleague, people send a link that carries the
 * inputs, so no account id has to leave this table.
 */
@entity()
@role('authenticated', ['create', 'read', 'update', 'delete'], {
  policy: (claims, item) => claims.sub.eq(item.owner_id),
})
export class Scenario {
  @uuid() id!: string;
  @text({ min: 1, max: 120 }) name!: string;
  @set('quake', 'outage') kind!: 'quake' | 'outage';
  /** The inputs, as JSON. Opening a scenario works the result out again. */
  @text({ max: 4000 }) definition!: string;
  /** The result when it was saved, for the list only. */
  @decimal({ default: 0 }) lostProfitUsd!: number;
  @text({ max: 200 }) owner_id!: string;
  @date() createdAt!: Date;
  @date() updatedAt!: Date;
}
