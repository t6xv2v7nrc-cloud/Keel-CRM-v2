// The number on Keel's own icon: the same total as the red badges on the tabs (newBadges.ts), nothing at 0. An iPhone shows it
// only for Keel on the Home Screen with notifications allowed; anywhere that cannot, nothing happens and nothing is said.
//
// It is also written down where the service worker can read it: while Keel is closed, public/sw.js adds to it as each
// notification arrives, and the true number goes back in as soon as Keel is open again.
export const ICON_CACHE = 'keel-icon', ICON_KEY = '/icon-number';
type WithIcon = Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

export function iconNumber(n: number) {
  const nav = navigator as WithIcon;
  if (!nav.setAppBadge || !nav.clearAppBadge) return;
  (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => {}); // not on the Home Screen, or not allowed
  if ('caches' in window) caches.open(ICON_CACHE).then((c) => c.put(ICON_KEY, new Response(String(n)))).catch(() => {});
}
