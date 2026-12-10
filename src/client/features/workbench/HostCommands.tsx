import type { PropsRuntime } from "@deepseek-ai/dsh-client-ui-slots/client";
import { useEffect } from "react";
import { translate } from "../../i18n/index.ts";
import { useCanvasState } from "../canvases/state.ts";
import { currentSidebarSession } from "../conversations/current-session.ts";

/** Shell lifetime, so an explicit open also works while the workspace is closed. */
export function HostCommands({
  useSessions,
  open,
}: PropsRuntime<"shell.overlay"> & { open: () => void }) {
  const sessionId = useSessions(currentSidebarSession);
  useEffect(() => {
    const controller = new AbortController();
    const clientId = crypto.randomUUID();
    let busy = false;
    const post = async (path: string, body: unknown) => {
      const response = await fetch("/sky-canvas/api/workbench/" + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Workbench " + response.status);
      return response.json();
    };
    const tick = async () => {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        const result = await post("poll", {
          clientId,
          visible: !document.hidden,
          sessionId,
          canvasId: useCanvasState.getState().selectedId,
        });
        for (const command of result.commands as { id: string; canvasId: string }[]) {
          let error: string | undefined;
          try {
            useCanvasState.getState().select(command.canvasId);
            open();
            const until = performance.now() + 6000;
            while (!controller.signal.aborted && performance.now() < until) {
              const board = document.querySelector<HTMLElement>(
                '[data-sky-board][data-phase="ready"]',
              );
              if (board?.dataset.canvasId === command.canvasId) break;
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
            const board = document.querySelector<HTMLElement>(
              '[data-sky-board][data-phase="ready"]',
            );
            if (board?.dataset.canvasId !== command.canvasId)
              throw new Error(translate("host.notReady"));
          } catch (cause) {
            error = String(cause);
          }
          await post("ack", { clientId, id: command.id, error });
        }
      } catch {
        /* Reconnect on next tick; never disturb native host navigation. */
      } finally {
        busy = false;
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 1000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [sessionId, open]);
  return null;
}
