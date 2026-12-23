import type { ReactNode } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

import { ErrorFallback } from '@/ErrorFallback';
import { ThemeContext } from '@/hooks/theme.context';
import { useAppTheme } from '@/hooks/use-theme';

/** Theme and a last resort for errors, around the real app and the demo. */
export function Surroundings({ children }: { children: ReactNode }) {
  const { isDark, toggleTheme } = useAppTheme();
  return (
    <ThemeContext.Provider value={{ isDark, toggleTheme }}>
      <ErrorBoundary FallbackComponent={ErrorFallback}>{children}</ErrorBoundary>
    </ThemeContext.Provider>
  );
}
