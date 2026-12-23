import { createContext, useContext } from 'react';

import type { Backend } from './types';

export interface Connection {
  backend: Backend;
  /** A first guess at the person's name, from their sign-in address. */
  suggestedName: string;
}

export const BackendContext = createContext<Connection | null>(null);

export function useConnection(): Connection {
  const connection = useContext(BackendContext);
  if (!connection) throw new Error('No backend is connected.');
  return connection;
}
