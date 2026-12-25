// Service worker: only shows our own "no internet" page when a page can't be reached.
// Alerts, camera data and footage are never stored on the device, so nothing old is shown as current.
const CACHE = "kavach-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll([OFFLINE, "/kairos-logo.png"]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("kavach-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
  } else if (new URL(request.url).pathname === "/kairos-logo.png") {
    // Used by the offline page.
    event.respondWith(fetch(request).catch(() => caches.match("/kairos-logo.png")));
  }
});
