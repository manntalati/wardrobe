/* Wardrobe service worker.
 * - Receives photos shared to the installed app (Android share sheet) and hands them to the page.
 * - Keeps the app shell and built assets cached so the app opens instantly and offline.
 * API requests (another origin in production, or /api/*) always go to the network. */

const SHELL_CACHE = 'wardrobe-shell-v1';
const SHARE_CACHE = 'wardrobe-share';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(['/', '/manifest.webmanifest'])));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith('wardrobe-shell-') && key !== SHELL_CACHE).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {
    event.respondWith(appShell(request));
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    // Built assets have content hashes in their names, so a cached copy is always correct.
    event.respondWith(cacheFirst(request));
  }
});

/** Stores shared photos for the page to pick up, then opens the Add screen. */
async function receiveShare(request) {
  try {
    const form = await request.formData();
    const files = form.getAll('photos').filter((value) => typeof value === 'object' && value.size > 0);
    const cache = await caches.open(SHARE_CACHE);
    const batch = Date.now();
    await Promise.all(
      files.map((file, index) =>
        cache.put(
          `/shared/${batch}-${index}`,
          new Response(file, {
            headers: {
              'Content-Type': file.type || 'application/octet-stream',
              'X-File-Name': encodeURIComponent(file.name || `shared-${index}.jpg`),
            },
          }),
        ),
      ),
    );
  } catch (err) {
    console.error('Could not receive shared photos', err);
  }
  return Response.redirect('/?view=add&shared=1', 303);
}

/** Fresh page when online, cached shell when not. */
async function appShell(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put('/', response.clone());
    return response;
  } catch {
    return (await cache.match('/')) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}
