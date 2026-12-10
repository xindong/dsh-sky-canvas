import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { type Translate, TranslateProvider } from "../../i18n/index.ts";
import { CanvasWorkspace } from "../canvases/CanvasWorkspace.tsx";
import { ChatOutlet } from "../conversations/outlet.ts";
import { ServerEvents } from "../events/ServerEvents.tsx";
import type { WorkbenchProps } from "./host.ts";
import { useSeatHeight } from "./useSeatHeight.ts";

/** This root never binds to a Session: only its native conversation child does. */
export function Workbench({ renderSlot, t }: WorkbenchProps) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const [outlet, setOutlet] = useState<HTMLElement | null>(null);
  useSeatHeight(outlet);
  return (
    <QueryClientProvider client={client}>
      <ServerEvents />
      <TranslateProvider value={t as Translate}>
        <ChatOutlet.Provider value={outlet}>
          <section
            data-sky-workbench
            className="sky:relative sky:size-full sky:min-w-0 sky:overflow-hidden sky:[font:13px/1.5_var(--dsw-font-family)] sky:text-foreground sky:bg-platform sky:[--chat-width:340px] sky:max-[1100px]:[--chat-width:300px] sky:max-[750px]:[--chat-width:42%] sky:[&_*]:box-border"
            aria-label={t("host.workbench")}
          >
            <CanvasWorkspace />
            <div data-sky-conversation className="sky:absolute sky:inset-0 sky:pointer-events-none">
              {renderSlot("sky-canvas.conversation", {})}
            </div>
            <aside
              ref={setOutlet}
              className="sky:[--dsh-composer-side-clearance:8px] sky:[--dsh-chat-content-width:min(calc(100%_-_32px),880px)] sky:absolute sky:inset-y-0 sky:right-0 sky:w-[var(--chat-width)] sky:overflow-hidden sky:pointer-events-auto sky:border-l-[0.5px] sky:border-border sky:bg-background sky:flex sky:flex-col sky:pb-[var(--sky-seat-height,0px)] sky:[&>*]:flex-1 sky:[&>*]:min-h-0"
              aria-label={t("host.chat")}
            />
          </section>
        </ChatOutlet.Provider>
      </TranslateProvider>
    </QueryClientProvider>
  );
}
