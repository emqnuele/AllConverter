import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { noStringEval } from "./plugins/noStringEval";

export default defineConfig(({ isSsrBuild, command }) => ({
  plugins: [
    noStringEval(),
    react(),
    tailwindcss(),
    !isSsrBuild &&
      VitePWA({
        registerType: "autoUpdate",
        // an external script keeps the page free of inline code under the strict csp
        injectRegister: "script-defer",
        manifest: false,
        workbox: {
          // receives files from the system share sheet (see share_target in the manifest)
          importScripts: ["/share-target.js"],
          // the app shell is precached; codecs and pdf data are cached the first time they are used
          globPatterns: ["assets/index-*.{js,css}", "assets/*.woff2", "*.{svg,png,webmanifest}"],
          globIgnores: ["__test__/**", "og-image.png"],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === "navigate",
              handler: "NetworkFirst",
              options: { cacheName: "pages", networkTimeoutSeconds: 3, expiration: { maxEntries: 60 } },
            },
            {
              urlPattern: ({ url }) => url.pathname.startsWith("/assets/") || url.pathname.startsWith("/pdfjs/"),
              handler: "CacheFirst",
              options: { cacheName: "engines", expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 90 } },
            },
          ],
        },
      }),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      ...(command === "serve" ? { "wasm-feature-detect": fileURLToPath(new URL("./dev/singleThreadCodecs.js", import.meta.url)) } : {}),
    },
  },
  worker: {
    format: "es",
    plugins: () => [noStringEval()],
    // under coep a worker script needs the header itself; this path drops copies cached before the site sent it
    rolldownOptions: { output: { entryFileNames: "assets/workers/[name]-[hash].js" } },
  },
  // the jsquash codecs locate their wasm via import.meta.url, which pre-bundling breaks
  optimizeDeps: { exclude: ["@jsquash/avif", "@jsquash/jpeg", "@jsquash/webp", "@jsquash/png", "@jsquash/oxipng"] },
  server: {
    port: 5173,
    // the same isolation the production server sends, so the AI models get their threads in development too
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), browsing-topics=()",
    },
    proxy: { "/api": { target: "http://localhost:8000", changeOrigin: true } },
  },
  build: {
    target: "es2023",
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
}));
