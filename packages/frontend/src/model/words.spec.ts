import { findReplay, indexNetwork, sampleNetwork } from '@rayfin-app/shared';
import { describe, expect, it } from 'vitest';

import {
  addDays,
  ago,
  dayRange,
  days,
  duration,
  listOf,
  money,
} from '@/ui/format';

import { eventDate, eventName, makesNote, messageToSite, shakingWords } from './words';

const net = indexNetwork(sampleNetwork());
const kumamoto = findReplay('usgs:us20005iis')!;

describe('numbers in words', () => {
  it('writes money the way people say it', () => {
    expect([0, 0.4, 999, 1499, 539_400, 999_499, 999_500, 9_797_467, 124e6].map(money)).toEqual([
      '$0', '$0', '$999', '$1K', '$539K', '$999K', '$1.0M', '$9.8M', '$124M',
    ]);
  });

  it('counts days without false precision', () => {
    expect([1, 0.96, 7.24, 9.96, 30.5].map(days)).toEqual([
      '1 day', '1 day', '7.2 days', '10 days', '31 days',
    ]);
    expect(dayRange(31.6, 112.2)).toBe('32 to 112 days');
    expect(dayRange(1.2, 0.8)).toBe('1 day');
  });

  it('tells how long ago and how long it took', () => {
    const now = Date.UTC(2026, 11, 23, 12);
    const before = (minutes: number) => ago(new Date(now - minutes * 60_000), now);
    expect([0, 59, 60, 1439, 1440, 2 * 1440].map(before)).toEqual([
      'just now', '59 min ago', '1 h ago', '23 h ago', '1 day ago', '2 days ago',
    ]);
    expect([30e3, 14 * 60e3, 47 * 3.6e6, 96 * 3.6e6].map(duration)).toEqual([
      'less than a minute', '14 min', '47 h', '4 days',
    ]);
    expect(addDays('2026-12-23T00:00:00Z', 1.5).toISOString()).toBe('2026-12-24T12:00:00.000Z');
  });
});

describe('sentences', () => {
  it('names an event as people know it', () => {
    expect(eventName(kumamoto)).toBe('Magnitude 7.0, near Kumamoto, Japan');
    expect(eventName({ kind: 'quake', magnitude: 5.24, title: '9 km S of Hsinchu' })).toBe(
      'Magnitude 5.2, 9 km S of Hsinchu'
    );
    const named = (title: string) =>
      eventName({ kind: 'quake', magnitude: 7, title }).replace('Magnitude 7.0, ', '');
    expect(named('East of Hokkaido, Japan')).toBe('east of Hokkaido, Japan');
    expect(named('near the east coast of Honshu')).toBe('near the east coast of Honshu');
    expect(named('Off the coast of Oregon')).toBe('off the coast of Oregon');
    expect(named('Northern Sumatra, Indonesia')).toBe('near Northern Sumatra, Indonesia');
    expect(named('5km S of Hualien')).toBe('5km S of Hualien');
    expect(eventName(findReplay('gdacs:TC:1001090')!)).toBe('Typhoon Yagi');
    // It struck at 01:25 local time, still the 15th in Greenwich.
    expect(eventDate(kumamoto)).toBe('16 Apr 2016');
  });

  it('lists things the way they are said', () => {
    expect(listOf([])).toBe('');
    expect(listOf(['Tour'])).toBe('Tour');
    expect(listOf(['City', 'Tour', 'Cargo'])).toBe('City, Tour and Cargo');
    expect(makesNote(net, net.site.get('KMJ')!)).toBe('Makes the microcontroller.');
    expect(shakingWords(8)).toBe('VIII, severe');
    expect(shakingWords(7.68)).toBe('VIII (7.7), severe');
    // Never a numeral that the number beside it contradicts.
    expect(shakingWords(7.46)).toBe('VIII (7.5), severe');
  });

  it('asks after the people before the parts', () => {
    const text = messageToSite(net, net.site.get('KMJ')!, kumamoto);
    expect(text.indexOf('safe?')).toBeLessThan(text.indexOf('production'));
    expect(text).toContain('Kumamoto chip plant');
    expect(text).toContain('the microcontroller');
  });
});
