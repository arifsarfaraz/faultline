import { useState } from 'react';

import App from './App';
import { Surroundings } from './app/Surroundings';
import type { Connection } from './backend/context';
import { demoBackend } from './backend/demo-backend';
import { readLiveFeeds } from './backend/demo-feeds';

/** The app on its sample network, without Fabric and without saving anything. */
export function Demo() {
  const [connection] = useState<Connection>(() => ({
    backend: demoBackend(readLiveFeeds()),
    suggestedName: 'You',
  }));
  return (
    <Surroundings>
      <App connection={connection} />
    </Surroundings>
  );
}
