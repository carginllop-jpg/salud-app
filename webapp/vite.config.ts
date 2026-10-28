/// <reference types="vitest/config" />
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/** Archivos de `public/` que deben estar disponibles sin conexión. */
const PUBLIC_FILES = [
  "manifest.webmanifest",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
];

/** Fotos y GIF de los ejercicios: pesan mucho, así que no se descargan al instalar, sino al abrir su «i». */
const PHOTO = /^assets\/.*\.(gif|webp|png|jpe?g)$/;

/**
 * Genera `sw.js` con la lista exacta de archivos del build. Su versión es el hash del contenido,
 * así que cada despliegue con cambios instala un service worker nuevo y el anterior se descarta.
 */
function serviceWorker(): Plugin {
  return {
    name: "salud-service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      const hash = createHash("sha256");
      const assets: string[] = [];
      for (const [fileName, output] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        if (fileName.endsWith(".map")) continue;
        hash.update(fileName);
        hash.update(output.type === "chunk" ? output.code : output.source);
        if (fileName !== "index.html" && !PHOTO.test(fileName)) assets.push(`./${fileName}`);
      }
      const version = hash.digest("hex").slice(0, 12);
      const files = ["./", ...assets, ...PUBLIC_FILES.map((file) => `./${file}`)];
      this.emitFile({ type: "asset", fileName: "sw.js", source: serviceWorkerSource(version, files) });
      this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version }) });
    },
  };
}

function serviceWorkerSource(version: string, files: string[]): string {
  return `// Generado en el build. No editar.
const VERSION = ${JSON.stringify(version)};
const CACHE = "salud-" + VERSION;
const FILES = ${JSON.stringify(files)};
// Las fotos de los ejercicios van en su propia caché, que no se borra al actualizar: cada una se baja una sola vez.
const PHOTOS = "ejercicios-salud";

self.addEventListener("install", (event) => {
  // cache: "reload" evita la caché HTTP: si no, podría guardarse un index.html anterior que apunta
  // a archivos que ya no existen y la app se quedaría en blanco.
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("salud-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    // Con conexión, siempre el index.html publicado; sin conexión, el guardado.
    const index = new URL("./", self.location).href;
    event.respondWith(
      fetch(index, { cache: "no-store" })
        .then((response) => (response.ok ? response : caches.match(index).then((cached) => cached || response)))
        .catch(() => caches.match(index).then((cached) => cached || Response.error()))
    );
    return;
  }
  if (url.pathname.includes("/assets/") && /[.](gif|webp|png|jpe?g)$/.test(url.pathname)) {
    event.respondWith(
      caches.open(PHOTOS).then((cache) =>
        cache.match(request).then((cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
        )
      )
    );
    return;
  }
  event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
});
`;
}

export default defineConfig({
  base: "./",
  plugins: [serviceWorker()],
  esbuild: {
    jsx: "automatic",
    jsxImportSource: "preact",
  },
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    fs: {
      // Las semillas se comparten con la app nativa (../HealthTracker/Resources/Seed).
      allow: [fileURLToPath(new URL("..", import.meta.url))],
    },
  },
  build: {
    target: "safari16",
    sourcemap: false,
  },
  test: {
    include: ["test/**/*.test.ts"],
  },
});
