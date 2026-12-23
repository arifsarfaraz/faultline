import { date, entity, role, text, uuid } from '@microsoft/rayfin-core';

/**
 * The name an account goes by in the response log.
 *
 * The account id stays on the server. Colleagues see a name and a profile id.
 */
@entity()
@role('authenticated', 'read', { exclude: ['account_id'] })
export class Profile {
  @uuid() id!: string;
  @text({ max: 256, unique: true }) account_id!: string;
  @text({ min: 1, max: 80 }) displayName!: string;
  @date() createdAt!: Date;
  @date() updatedAt!: Date;
}
