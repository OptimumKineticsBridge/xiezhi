const SHELL_CACHE = "xiezhi-shell-v2";
const DATA_CACHE = "xiezhi-data-v1";
const DATA_ORIGIN = "https://raw.githubusercontent.com";
const DATA_PREFIX = "/OptimumKineticsBridge/xiezhi-data/";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      cache.addAll([
        "/xiezhi/",
        "/xiezhi/index.html",
        "/xiezhi/icon.svg",
        "/xiezhi/manifest.webmanifest",
        "/xiezhi/icons/icon-192.png",
        "/xiezhi/icons/icon-512.png",
      ]),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== DATA_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Network-first with offline cache fallback for EOD market JSON
  if (url.origin === DATA_ORIGIN && url.pathname.startsWith(DATA_PREFIX)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(DATA_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request)),
    );
    return;
  }

  if (url.origin !== self.location.origin || !url.pathname.startsWith("/xiezhi/")) {
    return;
  }

  // Navigation requests: network-first so new deployments appear immediately
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match("/xiezhi/index.html")),
    );
    return;
  }

  // Same-origin static assets: stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    }),
  );
});
