import { beforeEach, describe, expect, it, vi } from 'vitest';

import { hedged } from './hedged';

const after = (ms: number, end: string | Error) =>
  new Promise<string>((resolve, reject) =>
    setTimeout(() => (end instanceof Error ? reject(end) : resolve(end)), ms)
  );

describe('hedged calls', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    return () => vi.useRealTimers();
  });

  /** Runs `answers` in turn and says what came back, when, and for how many calls. */
  const run = async (...answers: (() => Promise<string>)[]) => {
    const send = vi.fn(() => answers[send.mock.calls.length - 1]());
    const from = Date.now();
    let end = '';
    void hedged(send, 2000).then(
      (value) => (end = `${value} at ${Date.now() - from}`),
      (error: Error) => (end = `${error.message} at ${Date.now() - from}`)
    );
    await vi.advanceTimersByTimeAsync(60_000);
    return `${end}, ${send.mock.calls.length} sent`;
  };
  const hung = () => after(21_000, new Error('502'));

  it('sends one call when it answers in time', async () => {
    expect(await run(() => after(300, 'yes'))).toBe('yes at 300, 1 sent');
  });

  it('passes a quick refusal on at once', async () => {
    expect(await run(() => after(300, new Error('no')))).toBe('no at 300, 1 sent');
  });

  it('does not wait for a call that hangs', async () => {
    expect(await run(hung, () => after(300, 'yes'))).toBe('yes at 2300, 2 sent');
  });

  it('takes the first call when that one succeeds after all', async () => {
    // The second is refused because the first already did the work.
    expect(
      await run(() => after(4000, 'yes'), () => after(300, new Error('twice')))
    ).toBe('yes at 4000, 2 sent');
  });

  it('gives the first reason when both fail', async () => {
    expect(await run(hung, () => after(300, new Error('no')))).toBe(
      '502 at 21000, 2 sent'
    );
  });
});
