import '@fontsource-variable/schibsted-grotesk';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { sweepIndexes } from './lib/library';
import { migrateLegacy } from './lib/legacy';
import { refreshStaleModels } from './lib/models';
import { startAnalytics } from './lib/analytics';
import { applyTheme } from './lib/theme';

applyTheme();
startAnalytics();
for (const old of ['omnichat.models', 'omnichat.models.2', 'omnichat.models.3']) localStorage.removeItem(old); // older cache formats
void migrateLegacy()
  .catch((error) => console.error('Could not bring over the old chat', error))
  .then(refreshStaleModels)
  .then(sweepIndexes);

// Development only: on a published page, anything holding the bridge could read someone's chats.
if (import.meta.env.DEV) {
  const { createAgent } = await import('@ui-sdk/react/agent');
  Object.assign(window, { agent: createAgent() });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
