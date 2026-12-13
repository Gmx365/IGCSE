const CACHE_NAME = "igcse-schedule-pwa-v12";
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
      if (self.clients.openWindow) return self.clients.openWindow("./");
    })
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const req = event.request;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  // CRITICAL: Never intercept cross-origin APIs (Firebase RTDB, SaveMyExams, etc.)
  if (url.origin !== self.location.origin) return;

  const isNav = req.mode === "navigate"
    || req.destination === "document"
    || url.pathname.endsWith("/")
    || url.pathname.endsWith("/index.html");

  if (isNav) {
    event.respondWith(
      fetch(req, { cache: "no-store" }).then((resp) => {
        if (resp && resp.status === 200) {
          const clone1 = resp.clone();
          const clone2 = resp.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put("./index.html", clone1);
            cache.put("./", clone2);
          });
        }
        return resp;
      }).catch(() => caches.match("./index.html").then((c) => c || caches.match("./")))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const netFetch = fetch(req).then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return resp;
      }).catch(() => cached);
      return cached || netFetch;
    })
  );
});
