import * as Sentry from "@sentry/electron/renderer";
import { StrictMode } from "react";

Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
});
import { createRoot } from "react-dom/client";
import App from "./App.js";
import "./styles.css";
import { applyTheme } from "./hooks/useTheme.js";

// Antes del primer render, para que no parpadee el tema equivocado.
applyTheme();

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
