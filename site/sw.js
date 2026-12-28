// Network first, so news stays current; the last copy is shown when offline.
const CACHE = "edtech-today";
const SHELL = ["./", "style.css", "core.js", "today.js", "browse.js", "bench.js", "setup.js", "app.js", "data.json", "manifest.webmanifest", "icon.svg", "icon-192.png",
  "fonts/archivo-latin.woff2", "fonts/archivo-latin-ext.woff2", "fonts/atkinson-next-latin.woff2", "fonts/atkinson-next-latin-ext.woff2"];

// Save every file on the first visit; one missing file must not block the rest.
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.allSettled(SHELL.map((path) => cache.add(new Request(path, { cache: "no-cache" }))))));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(caches.open(CACHE).then(async (cache) => {
    try {
      const res = await fetch(event.request, { cache: "no-cache" });
      if (res.ok) await cache.put(event.request, res.clone()).catch(() => {});
      return res;
    } catch {
      return (await cache.match(event.request, { ignoreSearch: true })) ?? (event.request.mode === "navigate" ? await cache.match("./") : null) ?? Response.error();
    }
  }));
});
