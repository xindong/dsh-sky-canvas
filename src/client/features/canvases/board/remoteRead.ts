import type { BoardDocument } from "pixiboardjs/core";
import { translate } from "../../../i18n/index.ts";
import { withUsableViewport } from "./viewport.ts";

/** REST reads behind reconciliation: events say "pull", these are the pulls. */
export function remoteReader(canvasId: string, signal: AbortSignal) {
  const base = `/sky-canvas/api/canvases/${encodeURIComponent(canvasId)}`;
  const get = async (path: string) => {
    const response = await fetch(base + path, { signal });
    if (!response.ok) throw new Error(translate("sync.loadFailed", { status: response.status }));
    return response.json();
  };
  return {
    url: `${base}/document`,
    document: async () => withUsableViewport((await get("/document")).document as BoardDocument),
    /** Cheap: lets an event-driven refresh skip the full document when nothing moved. */
    revision: async () => (await get("/revision")).revision as number,
  };
}

/** Runs `task` at most once at a time; calls made meanwhile collapse into one more run. */
export function coalesced(task: () => Promise<void>) {
  let running: Promise<void> | undefined;
  let again = false;
  const run = () => {
    if (running) {
      again = true;
      return;
    }
    running = task().finally(() => {
      running = undefined;
      if (again) {
        again = false;
        run();
      }
    });
  };
  return run;
}
