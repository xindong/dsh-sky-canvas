import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CanvasWorkspace } from "./features/canvases/CanvasWorkspace.tsx";
import "./app.css";
import "./features/workbench/host.css";
import "./standalone.css";
import { translate } from "./i18n/index.ts";

// The standalone page previews only canvas APIs. Real conversations require DSH.
const root = document.getElementById("root");
if (!root) throw new Error("画布根元素不存在");
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <section className="sky:relative sky:size-full sky:min-w-0 sky:overflow-hidden sky:[font:13px/1.5_var(--dsw-font-family)] sky:text-foreground sky:bg-platform sky:[--chat-width:340px] sky:max-[1100px]:[--chat-width:300px] sky:max-[750px]:[--chat-width:42%] sky:[&_*]:box-border">
        <CanvasWorkspace />
        <aside className="sky:[--dsh-composer-side-clearance:8px] sky:[--dsh-chat-content-width:min(calc(100%_-_32px),880px)] sky:absolute sky:inset-y-0 sky:right-0 sky:w-[var(--chat-width)] sky:overflow-hidden sky:pointer-events-auto sky:border-l-[0.5px] sky:border-border sky:bg-background sky:flex sky:flex-col sky:[&>*]:flex-1 sky:[&>*]:min-h-0">
          <p className="sky:p-6 sky:text-tertiary">{translate("host.standalone")}</p>
        </aside>
      </section>
    </QueryClientProvider>
  </StrictMode>,
);
