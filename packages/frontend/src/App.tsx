import { QueryClientProvider, QueryErrorResetBoundary } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';

import { DemoNote } from './app/DemoNote';
import { Header } from './app/Header';
import { useRoute, type ViewName } from './app/router';
import { BackendContext, type Connection } from './backend/context';
import { createQueryClient } from './backend/queries';
import { ErrorFallback } from './ErrorFallback';
import { LogView } from './views/log/LogView';
import { MethodView } from './views/method/MethodView';
import { NowView } from './views/now/NowView';
import { WeakPointsView } from './views/weak-points/WeakPointsView';
import { WhatIfView } from './views/what-if/WhatIfView';

import './app/shell.css';

export default function App({ connection }: { connection: Connection }) {
  const [client] = useState(createQueryClient);
  const { view } = useRoute();
  const { isDemo } = connection.backend;
  return (
    <QueryClientProvider client={client}>
      <BackendContext value={connection}>
        <div className={isDemo ? 'app has-note' : 'app'}>
          <Header />
          {isDemo && <DemoNote />}
          <QueryErrorResetBoundary>
            {({ reset }) => (
              <ErrorBoundary
                FallbackComponent={ErrorFallback}
                onReset={reset}
                // A page that broke must not take the next one with it.
                resetKeys={[view]}
              >
                <Suspense
                  fallback={<p className="waiting">Reading the network…</p>}
                >
                  <View name={view} />
                </Suspense>
              </ErrorBoundary>
            )}
          </QueryErrorResetBoundary>
        </div>
      </BackendContext>
    </QueryClientProvider>
  );
}

function View({ name }: { name: ViewName }) {
  switch (name) {
    case 'what-if':
      return <WhatIfView />;
    case 'weak-points':
      return <WeakPointsView />;
    case 'log':
      return <LogView />;
    case 'method':
      return <MethodView />;
    case 'now':
      return <NowView />;
  }
}
