// Service worker : l'app s'ouvre même avec un réseau faible. Les données (Supabase, Stripe) ne sont jamais mises en cache.
const CACHE = "oya-v11";
const SHELL = ["./", "index.html", "style.css", "app.js", "finance.js", "classes.js", "shop.js", "shop-art.js", "api-demo.js", "api-supabase.js", "config.js", "manifest.webmanifest", "icons/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin) return; // API, polices, Stripe : réseau direct
  // réseau d'abord pour avoir la dernière version, cache en secours hors ligne
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match("index.html"))));
});
