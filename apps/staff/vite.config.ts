import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

const hub = process.env.PLATEFORM_HUB_URL ?? "http://localhost:8080";

export default defineConfig({
  // L'hub serve l'app dalla radice: le rotte di React Router tornano a index.html.
  base: "/",
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "Plateform",
        short_name: "Plateform",
        description: "Sala, cucina e cassa per ristoranti, bar ed eventi",
        lang: "it",
        theme_color: "#15243B",
        background_color: "#F3F6FB",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Solo i file dell'app: le API dell'hub non vanno mai in cache.
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/ws/],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  // Servita in LAN dall'hub e messa in cache dalla PWA: il peso conta poco.
  build: { chunkSizeWarningLimit: 900 },
  server: {
    proxy: {
      "/api": hub,
      "/ws": { target: hub.replace(/^http/, "ws"), ws: true },
    },
  },
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    environment: "jsdom",
  },
});
