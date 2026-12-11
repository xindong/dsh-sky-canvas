import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { type Translate, TranslateProvider } from "../../i18n/index.ts";
import { CanvasWorkspace } from "../canvases/CanvasWorkspace.tsx";
import { ChatOutlet } from "../conversations/outlet.ts";
import { ServerEvents } from "../events/ServerEvents.tsx";
import { ChatPanel } from "./ChatPanel.tsx";
import type { WorkbenchProps } from "./host.ts";

/** This root never binds to a Session: only its native conversation child does. */
export function Workbench({ renderSlot, t }: WorkbenchProps) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [outlet, setOutlet] = useState<HTMLElement | null>(null);
  return (
    <QueryClientProvider client={client}>
      <ServerEvents />
      <TranslateProvider value={t as Translate}>
        <ChatOutlet.Provider value={outlet}>
          <section
            data-sky-workbench
            className="sky:relative sky:size-full sky:min-w-0 sky:overflow-hidden sky:[font:13px/1.5_var(--dsw-font-family)] sky:text-foreground sky:bg-platform sky:[--panel-inset:12px] sky:[--panel-header-height:38px] sky:[--chat-width:340px] sky:max-[1100px]:[--chat-width:300px] sky:max-[750px]:[--chat-width:42%] sky:[&_*]:box-border"
            aria-label={t("host.workbench")}
          >
            <CanvasWorkspace />
            <div data-sky-conversation className="sky:absolute sky:inset-0 sky:pointer-events-none">
              {renderSlot("sky-canvas.conversation", {})}
            </div>
            <ChatPanel setOutlet={setOutlet} />
          </section>
        </ChatOutlet.Provider>
      </TranslateProvider>
    </QueryClientProvider>
  );
}
