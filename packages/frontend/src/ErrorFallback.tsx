import type { FallbackProps } from 'react-error-boundary';

import { Notice } from './app/Notice';

/** What people see when something broke, and a way back. */
export function ErrorFallback({ error, resetErrorBoundary }: FallbackProps) {
  const message = error instanceof Error ? error.message : String(error);
  if (import.meta.env.DEV) console.error('[ErrorBoundary]', error);
  return (
    <Notice title="This part could not be shown" isProblem>
      <p>Try again. If it keeps happening, this is what went wrong:</p>
      <pre>{message}</pre>
      <button
        type="button"
        className="button is-primary"
        onClick={resetErrorBoundary}
      >
        Try again
      </button>
    </Notice>
  );
}
