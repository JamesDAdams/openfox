/**
 * The app is served through a service worker (`vite-plugin-pwa`, precached
 * `index.html` + hashed assets). After an in-app update a plain reload is still
 * answered by the *old* worker, which serves the previous bundle — the new UI
 * only showed up on a manual hard reload. Drop the worker and its caches first.
 */
export async function reloadWithFreshAssets(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.map((registration) => registration.unregister()))
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
    }
  } catch {
    // Never block the reload: worst case we keep today's behavior.
  }
  window.location.reload()
}
