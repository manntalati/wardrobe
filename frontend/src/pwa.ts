/** Registers the service worker in production builds (it caches the app shell and receives shares). */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err: unknown) => {
      console.warn('Service worker registration failed', err);
    });
  });
}

const SHARE_CACHE = 'wardrobe-share';

/** Photos shared to the app through the share sheet, removed from the hand-off cache as they are read. */
export async function takeSharedFiles(): Promise<File[]> {
  if (typeof caches === 'undefined') return [];
  try {
    const cache = await caches.open(SHARE_CACHE);
    const requests = await cache.keys();
    const files: File[] = [];
    for (const request of requests) {
      const response = await cache.match(request);
      await cache.delete(request);
      if (!response) continue;
      const blob = await response.blob();
      const name = decodeURIComponent(response.headers.get('X-File-Name') ?? 'shared.jpg');
      files.push(new File([blob], name, { type: blob.type || response.headers.get('Content-Type') || '' }));
    }
    return files;
  } catch {
    return [];
  }
}
