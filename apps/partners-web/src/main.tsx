import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { apiUrl } from './lib/config';
import { startErrorReporting } from '../../../packages/ui/src/report-errors';

// Crashes and unhandled errors go to Admin → System → App errors.
startErrorReporting({ app: 'PARTNERS', endpoint: apiUrl('/v1/client-errors'), release: import.meta.env.DEV ? 'dev' : undefined });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
