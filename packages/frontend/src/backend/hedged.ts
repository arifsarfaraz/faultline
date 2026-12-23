/**
 * Sends a call again when the first one is slow, and takes whichever succeeds.
 *
 * At times a connection to the platform never opens, and the call fails only
 * after 21 seconds. The same call sent meanwhile is nearly always answered at
 * once. The design note has the measurements.
 *
 * Only for calls that are safe to repeat.
 */
export async function hedged<T>(
  send: () => Promise<T>,
  afterMs: number
): Promise<T> {
  const first = send();
  let timer: ReturnType<typeof setTimeout>;
  const isSlow = await Promise.race([
    first.then(
      () => false,
      () => false
    ),
    new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(true), afterMs);
    }),
  ]);
  clearTimeout(timer!);
  if (!isSlow) return first;
  return Promise.any([first, send()]).catch(({ errors }: AggregateError) => {
    throw errors[0];
  });
}
