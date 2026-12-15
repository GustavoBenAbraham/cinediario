/* CineDiario — service worker: atualização rápida + app shell offline */
const CACHE = "cinediario-v5";
const SHELL = [
  ".",
  "index.html",
  "styles.css",
  "app.js",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-maskable.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith("cinediario-") &&
          !k.startsWith("cinediario-pessoal-") && k !== CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  // A versão pessoal em /pessoal/ tem service worker e cache próprios.
  if (url.pathname.includes("/pessoal/")) return;

  const caminho = url.pathname.split("/").pop() || "index.html";
  const ehShell = event.request.mode === "navigate" ||
    ["", "index.html", "app.js", "styles.css", "manifest.webmanifest", "sw.js"].includes(caminho);

  if (ehShell) {
    // Network-first: com internet, HTML/JS/CSS novos vencem o cache antigo.
    // Sem internet, o shell salvo mantém o diário abrindo offline.
    event.respondWith(
      fetch(event.request, { cache: "no-cache" })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(event.request, { ignoreSearch: true });
          if (cached) return cached;
          if (event.request.mode === "navigate")
            return caches.match("index.html", { ignoreSearch: true });
          throw new Error("offline-sem-cache");
        })
    );
    return;
  }

  // Ícones e demais arquivos locais: cache primeiro, atualizando em segundo plano.
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
