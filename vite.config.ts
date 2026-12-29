import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const API = process.env.VITE_API_PROXY_TARGET ?? "http://localhost:3201";
const WEB_PORT = Number(process.env.VITE_WEB_PORT ?? 5190);

export default defineConfig({
  // Not the default "assets": that is also the app's page address for assets (/assets/:id).
  build: { assetsDir: "static" },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "WrenchIO",
        short_name: "WrenchIO",
        description: "Maintenance work orders, assets and parts",
        display: "standalone",
        start_url: "/",
        theme_color: "#011034",
        background_color: "#011034",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        // No screen sets text in italics, so the nine oblique files stay out of the offline cache.
        globIgnores: ["**/Allo-*Oblique*.woff2"],
        navigateFallbackDenylist: [/^\/api\//, /^\/storage\//],
      },
    }),
  ],
  server: {
    port: WEB_PORT,
    proxy: {
      "/api": { target: API, changeOrigin: false },
      "/storage": { target: API },
    },
  },
});
