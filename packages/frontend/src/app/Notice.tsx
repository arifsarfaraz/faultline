import type { ReactNode } from 'react';

import './notice.css';

/** One message in the middle of an otherwise empty screen. */
export function Notice({
  title,
  isProblem = false,
  children,
}: {
  title: string;
  /** Read out at once by a screen reader. */
  isProblem?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className="notice">
      <div role={isProblem ? 'alert' : undefined}>
        <h1>{title}</h1>
        {children}
      </div>
    </main>
  );
}
