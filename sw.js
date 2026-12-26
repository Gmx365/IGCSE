// v29 Production Service Worker
const CACHE_NAME = "igcse-schedule-pwa-v29";
const CORE_ASSETS = ["./", "./index.html", "./manifest.json"];
const OPTIONAL_ASSETS = ["./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        CORE_ASSETS.map(async (asset) => {
          const resp = await fetch(new Request(asset, { cache: "reload" }));
          if (!resp.ok) throw new Error("Failed to precache " + asset + " (" + resp.status + ")");
          await cache.put(asset, resp);
        })
      );
      await Promise.allSettled(
        OPTIONAL_ASSETS.map(async (asset) => {
          const resp = await fetch(new Request(asset, { cache: "reload" }));
          if (resp && resp.ok) await cache.put(asset, resp);
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const scope = self.registration.scope;
      for (const client of clients) {
        if (client.url && client.url.startsWith(scope) && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(scope);
    })
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const req = event.request;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  // CRITICAL: Never intercept cross-origin APIs (Firebase RTDB, SaveMyExams, PapaCambridge, Cambridge PDF)
  if (url.origin !== self.location.origin) return;

  const isNav = req.mode === "navigate"
    || req.destination === "document"
    || url.pathname.endsWith("/")
    || url.pathname.endsWith("/index.html");

  if (isNav) {
    event.respondWith(
      fetch(req.url, { cache: "no-store" }).then((resp) => {
        if (!resp || !resp.ok) {
          throw new Error("HTTP " + (resp ? resp.status : "ERR"));
        }
        const clone1 = resp.clone();
        const clone2 = resp.clone();
        event.waitUntil(
          caches.open(CACHE_NAME)
            .then((cache) => Promise.all([cache.put("./index.html", clone1), cache.put("./", clone2)]))
            .catch(() => {})
        );
        return resp;
      }).catch(() => caches.match("./index.html").then((c) => c || caches.match("./")).then((r) => r || new Response("Offline", { status: 503, statusText: "Offline" })))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const netFetch = fetch(req).then((resp) => {
        if (resp && resp.ok) {
          const clone = resp.clone();
          event.waitUntil(
            caches.open(CACHE_NAME)
              .then((cache) => cache.put(req, clone))
              .catch(() => {})
          );
        }
        return resp;
      }).catch(() => cached);
      return cached || netFetch.then((r) => r || new Response("Offline", { status: 503, statusText: "Offline" }));
    })
  );
});
