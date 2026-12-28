// Network first, so news stays current; the last copy is shown when offline.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(caches.open("edtech-today").then(async (cache) => {
    try {
      const res = await fetch(event.request, { cache: "no-cache" });
      if (res.ok) cache.put(event.request, res.clone());
      return res;
    } catch {
      return (await cache.match(event.request)) ?? Response.error();
    }
  }));
});
