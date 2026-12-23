import { nameFromEmail } from '@rayfin-app/shared';
import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { useAuth } from '@/hooks/auth.context';
import { getRayfinClient, type AppClient } from '@/lib/rayfin-client';

import type { Connection } from './context';
import { fabricBackend } from './fabric-backend';

/**
 * Connects the signed-in person to this app's own data and functions.
 *
 * Only a name guessed from their address is ever sent on, never the address.
 */
export function FabricConnection({
  children,
}: {
  children: (connection: Connection) => ReactNode;
}) {
  const user = useAuth().session?.user;
  const [client, setClient] = useState<AppClient | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let isCurrent = true;
    getRayfinClient().then(
      (ready) => isCurrent && setClient(ready),
      (reason: unknown) => isCurrent && setError(reason)
    );
    return () => {
      isCurrent = false;
    };
  }, []);

  const id = user?.id;
  const email = user?.email;
  const connection = useMemo(
    () =>
      client && id
        ? {
            backend: fabricBackend(client, id),
            suggestedName: nameFromEmail(email ?? ''),
          }
        : null,
    [client, id, email]
  );
  if (error) throw error;
  return connection ? children(connection) : null;
}
