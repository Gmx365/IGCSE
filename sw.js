// v31 Final Hardened Production Service Worker (F5 + F8 + Redirect Guard)
const CACHE_NAME = "study-os-pwa-v31";
const CORE_ASSETS = ["./", "./index.html", "./manifest.json"];
const OPTIONAL_ASSETS = ["./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        CORE_ASSETS.map(async (asset) => {
          const resp = await fetch(new Request(asset, { cache: "reload" }));
          if (!resp.ok || resp.redirected) throw new Error("Failed to precache " + asset + " (" + resp.status + ")");
          await cache.put(asset, resp);
        })
      );
      await Promise.allSettled(
        OPTIONAL_ASSETS.map(async (asset) => {
          const resp = await fetch(new Request(asset, { cache: "reload" }));
          if (resp && resp.ok && !resp.redirected) await cache.put(asset, resp);
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("study-os-pwa-") && k !== CACHE_NAME).map((k) => caches.delete(k))))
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

  // CRITICAL: Never intercept cross-origin APIs (Firebase RTDB, Google AI Studio, Aladhan, SaveMyExams, PapaCambridge, Cambridge PDF)
  if (url.origin !== self.location.origin) return;

  // F5 (W3): Only the app shell itself may refresh the cached app shell (prevents sibling HTML pages hijacking offline boot)
  const shell = new URL("./", self.registration.scope).pathname;
  const isNav = url.pathname === shell || url.pathname === shell + "index.html";

  if (isNav) {
    event.respondWith((async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      try {
        const resp = await fetch(req.url, { cache: "no-cache", signal: ctrl.signal });
        clearTimeout(timer);
        if (!resp || !resp.ok) throw new Error("HTTP " + (resp ? resp.status : "ERR"));
        if (!resp.redirected) {
          const clone1 = resp.clone();
          const clone2 = resp.clone();
          event.waitUntil(
            caches.open(CACHE_NAME)
              .then((cache) => Promise.all([cache.put("./index.html", clone1), cache.put("./", clone2)]))
              .catch(() => {})
          );
        }
        return resp;
      } catch (e) {
        clearTimeout(timer);
        const cached = (await caches.match("./index.html")) || (await caches.match("./"));
        return cached || new Response("Offline", { status: 503, statusText: "Offline" });
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const netFetch = fetch(req).then((resp) => {
        if (resp && resp.ok && !resp.redirected) {
          const clone = resp.clone();
          return caches.open(CACHE_NAME)
            .then((cache) => cache.put(req, clone))
            .catch(() => {})
            .then(() => resp);
        }
        return resp;
      }).catch(() => cached);
      if (cached) {
        event.waitUntil(netFetch.catch(() => {}));
        return cached;
      }
      return netFetch.then((r) => r || new Response("Offline", { status: 503, statusText: "Offline" }));
    })
  );
});
