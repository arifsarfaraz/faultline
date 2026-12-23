import { type ReactNode } from 'react';

import { Notice } from '@/app/Notice';
import { useAuth } from '@/hooks/auth.context';

/** Shows the app to signed-in people only, and says why when it cannot. */
export function AuthGate({ children }: { children: ReactNode }) {
  const {
    isLoading,
    isAuthenticated,
    canSignIn,
    signIn,
    isSigningIn,
    signInError,
    config,
    error,
  } = useAuth();

  if (isLoading) return <p className="waiting">Connecting to Fabric…</p>;

  if (config.kind === 'not-deployed') {
    return (
      <Notice title="This app has no Fabric backend yet">
        <p>
          Run <code>npm run dev</code> with an approved workspace, or deploy the
          app. Then reload.
        </p>
      </Notice>
    );
  }
  if (config.kind === 'incomplete') {
    return (
      <Notice title="Some settings are missing">
        <p>
          The dev server started without {config.missing.join(', ')}. Check the
          warnings it printed, then restart it.
        </p>
      </Notice>
    );
  }
  if (config.kind === 'config-error') {
    return (
      <Notice title="The app’s settings could not be read">
        <p>
          The app stopped, because its built-in settings could point at another
          environment. Deploy it again, then reload.
        </p>
        <pre>{config.message}</pre>
      </Notice>
    );
  }
  if (isAuthenticated) return <>{children}</>;

  if (!canSignIn) {
    return (
      <Notice title="Sign-in is not available">
        <p>{error?.message ?? 'Reload the page to try again.'}</p>
      </Notice>
    );
  }
  return (
    <Notice title={error ? 'You could not be signed in automatically' : 'Faultline'}>
      {error ? (
        <p role="alert">{error.message}</p>
      ) : (
        <p>
          Which supplier did that earthquake hit, what will it cost, and who is
          handling it?
        </p>
      )}
      <button
        type="button"
        className="button is-primary"
        disabled={isSigningIn}
        onClick={() => void signIn()}
      >
        {isSigningIn ? 'Signing in' : 'Sign in with Microsoft'}
      </button>
      {signInError && (
        <p role="alert" className="problem">
          {signInError.message}
        </p>
      )}
    </Notice>
  );
}
