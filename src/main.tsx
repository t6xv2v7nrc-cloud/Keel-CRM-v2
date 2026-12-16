import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { PageError } from './components/PageError';

// After Keel is updated, a phone that kept the old version open can ask for a piece of code that is no longer there
// (the map, Outlook). Reload once to pick up the new version instead of stopping on a blank screen.
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('keel.reloadedForUpdate') ?? 0);
    if (Date.now() - last < 30_000) return; // reloaded a moment ago: let the page say what went wrong
    sessionStorage.setItem('keel.reloadedForUpdate', String(Date.now()));
  } catch { /* private window: reload anyway */ }
  event.preventDefault();
  location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* if the whole app goes wrong, it says so and offers a reload, never a blank screen */}
    <PageError whole>
      <App />
    </PageError>
  </StrictMode>,
);

// Keep the app's code on the device so it opens fast (public/sw.js). Production only: the dev server and the harness skip it.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => { /* Keel still works, it just opens at network speed */ });
  });
}
