import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./app.css";
import "./standalone.css";

const root = document.getElementById("root");
if (!root) throw new Error("画布根元素不存在");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
