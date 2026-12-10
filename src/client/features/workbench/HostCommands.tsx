import type { PropsRuntime } from "@deepseek-ai/dsh-client-ui-slots/client";
import { useEffect } from "react";
import { translate } from "../../i18n/index.ts";
import { events, PAGE_ID } from "../../lib/events.ts";
import { useCanvasState } from "../canvases/state.ts";
import { currentSidebarSession } from "../conversations/current-session.ts";
import { createCommandRunner, type OpenCommand } from "./commandRunner.ts";

const POLL_MS = 1000;
const readyBoard = () =>
  document.querySelector<HTMLElement>('[data-sky-board][data-phase="ready"]')?.dataset.canvasId;

/**
 * Shell lifetime, so an explicit open also works while the workspace is closed.
 * While the event stream is live it is this page's presence and command inbox: presence is only
 * reported when it changes, and `open_canvas` arrives as a `command` event. When the stream is
 * down the page polls `/workbench/poll` once a second, exactly as before push existed.
 */
export function HostCommands({
  useSessions,
  open,
}: PropsRuntime<"shell.overlay"> & { open: () => void }) {
  const sessionId = useSessions(currentSidebarSession);
  useEffect(() => {
    const controller = new AbortController();
    const post = async (path: string, body: unknown) => {
      const response = await fetch(`/sky-canvas/api/workbench/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ clientId: PAGE_ID, ...(body as object) }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Workbench ${response.status}`);
      return response.json();
    };
    const presence = () => ({
      visible: !document.hidden,
      sessionId,
      canvasId: useCanvasState.getState().selectedId,
    });
    const run = createCommandRunner({
      show: (canvasId) => {
        useCanvasState.getState().select(canvasId);
        open();
      },
      ready: readyBoard,
      ack: (id, error) => post("ack", { id, error }),
      signal: controller.signal,
      notReady: translate("host.notReady"),
    });
    let busy = false;
    const poll = async () => {
      if (busy || controller.signal.aborted) return;
      busy = true;
      try {
        const result = await post("poll", presence());
        for (const command of result.commands as OpenCommand[]) await run(command);
      } catch {
        /* Reconnect on next tick; never disturb native host navigation. */
      } finally {
        busy = false;
      }
    };
    let timer: ReturnType<typeof setInterval> | undefined;
    const sync = () => {
      const live = events.status === "live";
      if (live && timer) timer = void clearInterval(timer);
      if (!live && !timer) {
        void poll();
        timer = setInterval(() => void poll(), POLL_MS);
      }
    };
    // Live: say where this page is whenever that changes (and once per connection).
    const report = () => {
      if (events.status === "live") void post("presence", presence()).catch(() => {});
    };
    const off = events.subscribe((event) => {
      if (event.type === "command") void run(event);
      else if (event.type === "status") sync();
      if (event.type === "ready") report();
    });
    sync();
    const offCanvas = useCanvasState.subscribe((state, previous) => {
      if (state.selectedId !== previous.selectedId) report();
    });
    document.addEventListener("visibilitychange", report);
    report();
    return () => {
      off();
      offCanvas();
      document.removeEventListener("visibilitychange", report);
      clearInterval(timer);
      controller.abort();
    };
  }, [sessionId, open]);
  return null;
}
