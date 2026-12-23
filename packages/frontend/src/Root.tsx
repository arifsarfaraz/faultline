import App from './App';
import { Surroundings } from './app/Surroundings';
import { FabricConnection } from './backend/FabricConnection';
import { AuthGate } from './components/auth-gate.component';
import { AuthProvider } from './hooks/use-auth';
import type { IAuthService } from './services/rayfin-auth.service';

export function Root({
  rayfinAuthService,
}: {
  rayfinAuthService: IAuthService;
}) {
  return (
    <Surroundings>
      <AuthProvider rayfinAuthService={rayfinAuthService}>
        <AuthGate>
          <FabricConnection>
            {(connection) => <App connection={connection} />}
          </FabricConnection>
        </AuthGate>
      </AuthProvider>
    </Surroundings>
  );
}
