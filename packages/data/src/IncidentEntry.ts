import { date, decimal, entity, int, one, role, set, text, uuid } from '@microsoft/rayfin-core';

import { Incident } from './Incident.js';

/**
 * One line in an incident's history. Added by the server, never changed.
 *
 * The name is copied as it was at the time. The profile id behind it says which
 * account it was, even if the name changes later.
 */
@entity()
@role('authenticated', 'read')
export class IncidentEntry {
  @uuid() id!: string;
  @uuid() incident_id!: string;
  @one(() => Incident) incident!: Incident;
  /** The incident's version after this change. */
  @int() version!: number;
  @set('opened', 'owner', 'contacted', 'confirmed', 'note', 'closed', 'reopened')
  kind!: 'opened' | 'owner' | 'contacted' | 'confirmed' | 'note' | 'closed' | 'reopened';
  @text({ optional: true, max: 1000 }) body?: string;
  @decimal({ optional: true, precision: 8, scale: 2 }) days?: number;
  @decimal({ optional: true, precision: 16, scale: 2 }) lossUsd?: number;
  @uuid() actorProfileId!: string;
  @text({ max: 80 }) actorName!: string;
  @date() at!: Date;
}
