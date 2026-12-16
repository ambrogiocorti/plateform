import "@fontsource-variable/inter";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App.js";
import { applyStoredTheme } from "./lib/theme.js";
import "./styles.css";

applyStoredTheme();
// PWA: l'app si apre e si ricarica senza Internet sui dispositivi già usati (§3.5).
// Gli aggiornamenti si applicano al prossimo avvio, mai durante il servizio.
registerSW({ immediate: true });

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
