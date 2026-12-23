import { describe, expect, it } from 'vitest';

import {
  actionsFor,
  checkChange,
  cleanText,
  incidentKey,
  INCIDENT_ACTIONS,
  nameFromEmail,
  NOTE_MAX,
} from '../src/incidents.js';
import { INCIDENT_STATUSES, type IncidentStatus } from '../src/records.js';

const change = (action: string, note: string | null = null, days: number | null = null) =>
  ({ action, note, days });
const NEW = { wasContacted: false, hasAnswer: false };
const ANSWERED = { wasContacted: true, hasAnswer: true };

describe('incident steps', () => {
  it('moves forward as people work on it', () => {
    let status: IncidentStatus = 'open';
    const step = (action: string, note?: string, days?: number) => {
      const result = checkChange(status, NEW, change(action, note ?? null, days ?? null));
      if (!result.ok) throw new Error(result.message);
      status = result.status;
      return result.entry;
    };
    expect(step('assign')).toBe('owner');
    expect(status).toBe('open');
    expect(step('contact', 'Called the site manager')).toBe('contacted');
    expect(status).toBe('contacted');
    expect(step('confirm', undefined, 12.34)).toBe('confirmed');
    expect(status).toBe('confirmed');
    expect(step('close')).toBe('closed');
    expect(status).toBe('closed');
  });

  it('offers exactly the steps it would accept', () => {
    for (const status of INCIDENT_STATUSES) {
      for (const action of INCIDENT_ACTIONS) {
        const result = checkChange(status, ANSWERED, change(action, 'A note', 3));
        expect(result.ok, `${status} ${action}`).toBe(actionsFor(status).includes(action));
      }
    }
  });

  it('protects a closed incident until it is reopened', () => {
    expect(checkChange('closed', ANSWERED, change('confirm', null, 5))).toMatchObject({
      ok: false, code: 'not-allowed',
    });
  });

  it('reopens an incident where it was left', () => {
    const reopened = (wasContacted: boolean, hasAnswer: boolean) =>
      checkChange('closed', { wasContacted, hasAnswer }, change('reopen'));
    expect(reopened(true, true)).toMatchObject({ status: 'confirmed' });
    expect(reopened(false, true)).toMatchObject({ status: 'confirmed' });
    expect(reopened(true, false)).toMatchObject({ status: 'contacted' });
    expect(reopened(false, false)).toMatchObject({ status: 'open' });
  });

  it('asks why before closing something nobody looked into', () => {
    expect(checkChange('open', NEW, change('close')).ok).toBe(false);
    expect(checkChange('open', NEW, change('close', '   ')).ok).toBe(false);
    expect(checkChange('open', NEW, change('close', 'Site was shut for holidays')).ok).toBe(true);
    expect(checkChange('contacted', NEW, change('close')).ok).toBe(true);
  });

  it('accepts zero days, because "no damage" is an answer', () => {
    expect(checkChange('open', NEW, change('confirm', null, 0))).toMatchObject({ ok: true, days: 0 });
    for (const days of [null, -1, NaN, Infinity, 4000]) {
      expect(checkChange('open', NEW, change('confirm', null, days)).ok).toBe(false);
    }
  });

  it('keeps answers in whole days, like the estimates', () => {
    expect(checkChange('open', NEW, change('confirm', null, 12.34))).toMatchObject({ days: 12 });
    expect(checkChange('open', NEW, change('confirm', null, 0.5))).toMatchObject({ days: 1 });
  });

  it('rejects made-up steps and empty or huge notes', () => {
    expect(checkChange('open', NEW, change('delete')).ok).toBe(false);
    expect(checkChange('open', NEW, change('note', ' ')).ok).toBe(false);
    expect(checkChange('open', NEW, change('note', 'x'.repeat(NOTE_MAX))).ok).toBe(true);
    expect(checkChange('open', NEW, change('note', 'x'.repeat(NOTE_MAX + 1))).ok).toBe(false);
  });
});

describe('incident keys', () => {
  it('keeps drills and live incidents apart', () => {
    expect(incidentKey(true, 'usgs:a', 'KMJ')).toBe('drill|usgs:a|KMJ');
    expect(incidentKey(false, 'usgs:a', 'KMJ')).toBe('live|usgs:a|KMJ');
  });
});

describe('text from people', () => {
  it('trims, drops hidden characters and keeps real ones', () => {
    expect(cleanText('  Águeda \u0000is fine\u202e ', 80)).toBe('Águeda is fine');
    expect(cleanText('line one\nline two', 80)).toBe('line one\nline two');
    expect(cleanText('', 80)).toBeNull();
    expect(cleanText(null, 80)).toBeNull();
    expect(cleanText('abcdef', 5)).toBeUndefined();
  });

  it('makes a readable name from an address', () => {
    expect(nameFromEmail('priya.nair@example.com')).toBe('Priya Nair');
    expect(nameFromEmail('SAM_LEE-3@example.com')).toBe('Sam Lee');
    expect(nameFromEmail('jo42@example.com')).toBe('Jo');
    expect(nameFromEmail(undefined)).toBe('Unnamed colleague');
  });
});
