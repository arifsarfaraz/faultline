import { createRoot } from 'react-dom/client';

import './styles/base.css';

const root = createRoot(document.getElementById('root')!);

// Vite drops the branch a build does not use, so the demo never ships to Fabric
// and the Fabric client never ships with the demo.
if (import.meta.env.MODE === 'demo') {
  const { Demo } = await import('./Demo');
  root.render(<Demo />);
} else {
  const { bootstrapAuth } = await import('./services/rayfin-auth.service');
  const { Root } = await import('./Root');
  root.render(<Root rayfinAuthService={await bootstrapAuth()} />);
}
