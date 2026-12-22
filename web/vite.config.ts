import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const API = process.env.API_URL ?? "http://localhost:8090";
const STORAGE = process.env.STORAGE_URL ?? "http://localhost:9010";

export default defineConfig({
  // Not the default "assets": that is also the app's page address for assets (/assets/:id).
  build: { assetsDir: "static" },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Upkeeper",
        short_name: "Upkeeper",
        description: "Maintenance work orders, assets and parts",
        display: "standalone",
        start_url: "/",
        theme_color: "#011034",
        background_color: "#011034",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallbackDenylist: [/^\/api\//, /^\/storage\//],
      },
    }),
  ],
  server: {
    port: Number(process.env.PORT ?? 5190),
    proxy: {
      "/api": { target: API, changeOrigin: true, rewrite: (p) => p.replace(/^\/api/, "") },
      // File links are signed for the storage host the API talks to (same trick as nginx.conf).
      "/storage": { target: STORAGE, headers: { host: "minio:9000" }, rewrite: (p) => p.replace(/^\/storage/, "") },
    },
  },
});
