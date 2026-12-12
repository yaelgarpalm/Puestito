/* Puestito service worker — cache-first para estáticos, network-first para API. */
const CACHE = "puestito-v5";
const PRECACHE = ["/", "/puesto", "/puesto/login", "/puesto/cobrar", "/puesto/cobrar-rapido", "/mercados", "/manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;

  // API: nunca cachear (datos financieros siempre frescos del servidor)
  if (url.pathname.startsWith("/api/")) return;

  // Assets de Next.js: network-first — los chunks cambian entre deploys y
  // Vercel los sirve como "immutable"; cache-first serviría JS viejo por 1 año.
  if (url.pathname.startsWith("/_next/")) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request)),
    );
    return;
  }

  // Navegación: network-first con fallback offline
  if (e.request.mode === "navigate") {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
          return res;
        })
        .catch(() =>
          caches.match(e.request).then(
            (hit) =>
              hit ??
              caches.match("/puesto").then((p) =>
                p ?? new Response(
                  "<h1 style='font-family:sans-serif;text-align:center;margin-top:20vh'>Sin conexión</h1><p style='text-align:center'>Puestito necesita internet para confirmar pagos. Las ventas en efectivo pueden registrarse cuando vuelva la conexión.</p>",
                  { headers: { "Content-Type": "text/html; charset=utf-8" } },
                ),
              ),
          ),
        ),
    );
    return;
  }

  // Estáticos: cache-first
  e.respondWith(
    caches.match(e.request).then(
      (hit) =>
        hit ??
        fetch(e.request).then((res) => {
          if (res.ok && (url.origin === location.origin || url.hostname.endsWith("bagisto.com"))) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        }),
    ),
  );
});
