import '@fontsource-variable/schibsted-grotesk';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { migrateLegacy } from './lib/legacy';
import { refreshStaleModels } from './lib/models';
import { applyTheme } from './lib/theme';

applyTheme();
for (const old of ['omnichat.models', 'omnichat.models.2']) localStorage.removeItem(old); // older cache formats
void migrateLegacy()
  .catch((error) => console.error('Could not bring over the old chat', error))
  .then(refreshStaleModels);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
