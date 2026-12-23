import type { EntryKind, IncidentStatus } from './records.js';

export const INCIDENT_ACTIONS = [
  'assign',
  'contact',
  'confirm',
  'note',
  'close',
  'reopen',
] as const;
export type IncidentAction = (typeof INCIDENT_ACTIONS)[number];

export const NOTE_MAX = 1000;
export const NAME_MAX = 80;
/** Ten years. Anything longer is a typing mistake. */
export const DAYS_MAX = 3650;

const ALLOWED: Readonly<Record<IncidentStatus, readonly IncidentAction[]>> = {
  open: ['assign', 'contact', 'confirm', 'note', 'close'],
  contacted: ['assign', 'contact', 'confirm', 'note', 'close'],
  confirmed: ['assign', 'confirm', 'note', 'close'],
  closed: ['note', 'reopen'],
};

export function actionsFor(status: IncidentStatus): readonly IncidentAction[] {
  return ALLOWED[status];
}

export interface IncidentChange {
  action: string;
  note: string | null;
  days: number | null;
}

/** How far an incident has come, for going back to that when it is reopened. */
export interface Progress {
  wasContacted: boolean;
  hasAnswer: boolean;
}

export type CheckedChange =
  | {
      ok: true;
      action: IncidentAction;
      status: IncidentStatus;
      entry: EntryKind;
      note: string | null;
      days: number | null;
    }
  | { ok: false; code: 'not-allowed' | 'invalid'; message: string };

/**
 * Decides whether a change is allowed and what it leads to.
 *
 * The server runs this before writing. The browser runs the same code to show
 * only the buttons that would work.
 */
export function checkChange(
  before: IncidentStatus,
  { wasContacted, hasAnswer }: Progress,
  change: IncidentChange
): CheckedChange {
  const action = INCIDENT_ACTIONS.find((known) => known === change.action);
  if (!action) return invalid('That is not something an incident can do.');
  if (!ALLOWED[before].includes(action)) {
    return {
      ok: false,
      code: 'not-allowed',
      message:
        before === 'closed'
          ? 'This incident is closed. Reopen it first.'
          : `This incident is ${before}, so that step does not apply.`,
    };
  }
  const note = cleanText(change.note, NOTE_MAX);
  if (note === undefined) {
    return invalid(`Keep the note under ${NOTE_MAX} characters.`);
  }
  const done = (
    status: IncidentStatus,
    entry: EntryKind,
    days: number | null = null
  ): CheckedChange => ({ ok: true, action, status, entry, note, days });

  switch (action) {
    case 'assign':
      return done(before, 'owner');
    case 'contact':
      return done('contacted', 'contacted');
    case 'confirm': {
      const { days } = change;
      if (days === null || !Number.isFinite(days) || days < 0 || days > DAYS_MAX) {
        return invalid('Enter the days the site expects to be down, 0 or more.');
      }
      return done('confirmed', 'confirmed', Math.round(days));
    }
    case 'note':
      return note ? done(before, 'note') : invalid('Write something first.');
    case 'close':
      return before === 'open' && !note
        ? invalid('Nobody has contacted the site yet. Say why this can close.')
        : done('closed', 'closed');
    case 'reopen':
      return done(
        hasAnswer ? 'confirmed' : wasContacted ? 'contacted' : 'open',
        'reopened'
      );
  }
}

function invalid(message: string): CheckedChange {
  return { ok: false, code: 'invalid', message };
}

/**
 * Trims text and drops control characters. Null when empty, undefined when it
 * is too long.
 */
export function cleanText(
  value: string | null | undefined,
  max: number
): string | null | undefined {
  const text = (value ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '')
    .trim();
  if (!text) return null;
  return text.length > max ? undefined : text;
}

export function incidentKey(
  isDrill: boolean,
  hazardKey: string,
  siteCode: string
): string {
  return `${isDrill ? 'drill' : 'live'}|${hazardKey}|${siteCode}`;
}

/** "maya.rao@example.com" to "Maya Rao". A starting point people can edit. */
export function nameFromEmail(email: string | null | undefined): string {
  const local = (email ?? '').split('@')[0].replace(/\d+$/, '');
  const words = local.split(/[._-]+/).filter(Boolean);
  if (words.length === 0) return 'Unnamed colleague';
  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ')
    .slice(0, NAME_MAX);
}
