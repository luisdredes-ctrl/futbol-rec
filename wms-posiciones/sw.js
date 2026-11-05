// Service worker: guarda la app para que abra aunque no haya señal en la bodega.
// Sube la versión cuando cambien los archivos.
const CACHE = "wms-posiciones-v1";
const FILES = [
  "./", "index.html", "css/styles.css", "js/config.js", "js/store.js", "js/app.js",
  "vendor/xlsx.full.min.js", "vendor/html5-qrcode.min.js", "vendor/qrcode.js", "vendor/supabase.js",
  "manifest.webmanifest", "icon.svg",
];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
// Red primero para los archivos de la app (así se ven los cambios), caché si no hay señal.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});
