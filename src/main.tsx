import "@fontsource-variable/jetbrains-mono";
import "allo-font/allo-friendly.css";
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";
import "./global.css";
import "./i18n";
import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { registerSW } from "virtual:pwa-register";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { persistOptions, queryClient } from "./api/offline";
import { App } from "./app/App";
import { AuthProvider } from "./app/auth";
import surfaces from "./components/surfaces.module.css";
import { reloadForNewRelease } from "./lib/stale-release";
import { cssVariablesResolver, theme } from "./theme";

// Caches the app itself so it opens with no signal, and updates on the next visit.
registerSW({ immediate: true });
window.addEventListener("vite:preloadError", reloadForNewRelease);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MantineProvider theme={theme} cssVariablesResolver={cssVariablesResolver} defaultColorScheme="auto">
      <Notifications classNames={{ root: surfaces.toasts }} />
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={persistOptions}
        onSuccess={() => void queryClient.resumePausedMutations()}
      >
        <AuthProvider>
          <App />
        </AuthProvider>
      </PersistQueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
