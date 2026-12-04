// Offline cache for the installed TradingNote app.
// Pages and scripts: network first (you always get the newest version when online), cache as fallback.
// The sync API is never cached. Data itself lives in localStorage, so it is available offline anyway.
const CACHE = "tradingnote-v1";

self.addEventListener("install", (event) => {
  // Deployed at the site root (/sw.js) the shell lives in app/; served from app/ itself it is beside us.
  const base = self.location.pathname.endsWith("/app/sw.js") ? "./" : "./app/";
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(["index.html", "app.css", "app.js", "manifest.webmanifest"].map((f) => base + f)).catch(() => {})));
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});
