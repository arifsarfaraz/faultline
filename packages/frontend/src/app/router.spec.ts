import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { go, hrefTo, parseHash, useRoute } from './router';

describe('addresses', () => {
  it('reads back what it writes', () => {
    const href = hrefTo('log', 'a b/ü', { event: 'usgs:us20005iis', empty: '', none: null });
    const { view, id, params } = parseHash(href);
    expect(view).toBe('log');
    expect(id).toBe('a b/ü');
    expect([...params]).toEqual([['event', 'usgs:us20005iis']]);
  });

  it('opens the first view for anything it does not know', () => {
    for (const hash of ['', '#', '#/', '#/nowhere', '#/%E0%A4%A']) {
      expect(parseHash(hash)).toMatchObject({ view: 'now', id: null });
    }
    expect(parseHash('#/log/%E0%A4%A')).toMatchObject({ view: 'log', id: null });
  });
});

describe('moving a slider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows every step at once but writes the address only when it settles', () => {
    const write = vi.spyOn(window.history, 'replaceState');
    const { result } = renderHook(() => useRoute());
    for (let days = 1; days <= 300; days++) {
      act(() => go(hrefTo('what-if', null, { stop: `KMJ.${days}` }), { replace: true }));
      expect(result.current.params.get('stop')).toBe(`KMJ.${days}`);
    }
    expect(write).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(300));
    expect(write).toHaveBeenCalledTimes(1);
    expect(window.location.hash).toBe('#/what-if?stop=KMJ.300');
  });

  it('keeps the last step in the history when leaving right away', () => {
    act(() => go(hrefTo('what-if', null, { stop: 'KMJ.45' }), { replace: true }));
    const write = vi.spyOn(window.history, 'replaceState');
    act(() => go(hrefTo('log')));
    expect(write).toHaveBeenCalledWith(null, '', '#/what-if?stop=KMJ.45');
    expect(window.location.hash).toBe('#/log');
  });
});
