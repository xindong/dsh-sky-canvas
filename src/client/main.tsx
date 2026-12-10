import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./app.css";
import "./features/workbench/host.css";
import "./standalone.css";
import { DevHost } from "./dev/DevHost.tsx";
import { installDevLocale } from "./dev/locale.ts";
import { installDevTheme } from "./dev/theme.ts";

// Dev bridge: a normal browser plays the DSH host (workbench, locale, session, Agent) via Vite HMR.
installDevLocale();
installDevTheme();
const root = document.getElementById("root");
if (!root) throw new Error("画布根元素不存在");
createRoot(root).render(
  <StrictMode>
    <DevHost />
  </StrictMode>,
);
