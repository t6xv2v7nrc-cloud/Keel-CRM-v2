// Keel's service worker: makes Keel open fast, especially from the home screen on a weak signal.
//
// - The app's code and styles (/assets/, named after their contents so they never change) are kept
//   on the device and used from there: opening Keel no longer downloads them every time.
// - The page itself always comes from the network, so a new version shows straight away. If the
//   network is slow (3 seconds) or gone, the copy kept from last time is used instead.
// - Client data is never kept here: Supabase, /api and anything on another site go straight to the
//   network, untouched. So does the page Microsoft sends an Outlook sign-in back to.
// - Notifications sent by Keel (push, turned on in Settings, My settings) are shown here, and a tap on one opens
//   Keel at the right page. Each adds to the number on Keel's icon while Keel is closed (src/lib/appIcon.ts).

const CACHE = 'keel-shell-v7';
const ICON = 'keel-icon', ICON_KEY = '/icon-number';
const PAGE = '/index.html';
const SLOW_MS = 3000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE && key !== ICON) await caches.delete(key);
    await self.clients.claim();
  })());
});

/** Keep only the code and styles the newest version uses. Each page of Keel is its own piece of code, so the list comes
 *  from the build (/pieces.json, vite.config.ts); without it nothing is thrown away. */
async function prune(cache) {
  const list = await fetch('/pieces.json', { cache: 'no-store' });
  if (!list.ok || !list.headers.get('content-type')?.includes('json')) return;
  const used = new Set(await list.json());
  for (const req of await cache.keys()) {
    const path = new URL(req.url).pathname;
    if (path.startsWith('/assets/') && !used.has(path)) await cache.delete(req);
  }
}

async function page(request) {
  const cache = await caches.open(CACHE);
  const fresh = fetch(request).then(async (res) => {
    if (res.ok && res.headers.get('content-type')?.includes('text/html')) {
      await cache.put(PAGE, res.clone());
      prune(cache).catch(() => {});
    }
    return res;
  });
  fresh.catch(() => {}); // offline: handled below; this only stops a stray error once the kept copy was used
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS, null));
  try {
    const first = await Promise.race([fresh, slow]);
    if (first) return first;
    return (await cache.match(PAGE)) ?? (await fresh);
  } catch {
    return (await cache.match(PAGE)) ?? Response.error();
  }
}

async function asset(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request);
  if (kept) return kept;
  const res = await fetch(request);
  // never a web page in place of a piece of code (what a server sends when the piece is gone)
  if (res.ok && !res.headers.get('content-type')?.includes('text/html')) cache.put(request, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/')) return;
  // the Outlook sign-in's return page: never kept as the app, never swapped for it
  if (url.pathname === '/outlook-redirect.html') return;
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(asset(request));
});

// ── Notifications (push) ────────────────────────────────────────────

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  counting = counting.then(() => addToIcon(Number.isFinite(data.n) ? data.n : 1)).catch(() => {});
  event.waitUntil(Promise.all([counting, self.registration.showNotification(data.title || 'Keel', {
    body: data.body || '',
    tag: data.tag || undefined,
    renotify: !!data.tag,
    data: { url: data.url || '/' },
    icon: '/icon-192.png',
    badge: '/favicon-32.png',
  })]));
});

// The number on Keel's icon while Keel is closed: what it was when Keel was last open, and each new thing since. One at a
// time, so that two arriving together both count. Keel puts the true number back when it opens.
let counting = Promise.resolve();
async function addToIcon(n) {
  if (!n || !self.navigator.setAppBadge) return;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  if (windows.some((w) => w.visibilityState === 'visible')) return; // Keel is being looked at and counts for itself
  const kept = await caches.open(ICON), was = await kept.match(ICON_KEY);
  const now = ((was && Number(await was.text())) || 0) + n;
  await kept.put(ICON_KEY, new Response(String(now)));
  await self.navigator.setAppBadge(now);
}

// a tap opens Keel at the page it is about: the open window if there is one, else a new one
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of windows) {
      if (new URL(w.url).origin !== self.location.origin) continue;
      await w.focus();
      if ('navigate' in w) await w.navigate(url).catch(() => {});
      return;
    }
    await self.clients.openWindow(url);
  })());
});
