// Service Worker: App-Dateien offline verfügbar machen. Daten (Boards) kommen immer live.
const VERSION = "kb-v18";
const CORE = [
  "./", "index.html", "styles.css", "app.js", "render.js", "store.js", "config.js",
  "adapters/common.js", "features.js", "stickers.js", "adapters/demo.js", "adapters/selfhost.js", "adapters/firebase.js",
  "vendor/katex/katex.min.css", "vendor/katex/katex.min.js", "vendor/katex/mhchem.min.js",
  "vendor/chart.umd.min.js", "vendor/qrcode.js", "manifest.webmanifest", "icons/icon.svg",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/api/") || url.pathname.endsWith("server-info.js")) return;
  // Netzwerk zuerst (immer neueste Version), bei fehlender Verbindung aus dem Cache
  e.respondWith(
    fetch(e.request.mode === "navigate" ? new Request(e.request.url, { cache: "no-cache", credentials: "same-origin" }) : new Request(e.request, { cache: "no-cache" })).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match("index.html")))
  );
});
