import type { BoardDocument } from "pixiboardjs/core";
import { translate } from "../../../i18n/index.ts";
import { withUsableViewport } from "./viewport.ts";

/** REST reads behind reconciliation: events say "pull", these are the pulls. */
export function remoteDocument(canvasId: string, signal: AbortSignal) {
  const base = `/sky-canvas/api/canvases/${encodeURIComponent(canvasId)}`;
  const get = async (path: string) => {
    const response = await fetch(base + path, { signal });
    if (!response.ok) throw new Error(translate("sync.loadFailed", { status: response.status }));
    return response.json();
  };
  return {
    save: (document: BoardDocument, baseRevision: number) =>
      fetch(`${base}/document`, {
        method: "PUT",
        signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ baseRevision, document }),
      }),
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

/** An import waits for any outstanding read before applying its own batch. */
export function serializePull<Stage>(
  pull: (force?: boolean, stage?: Stage) => Promise<void>,
  defer: () => void,
) {
  let pending: Promise<void> | undefined;
  return async (force?: boolean, stage?: Stage) => {
    while (pending && force) await pending;
    if (pending) {
      defer();
      return;
    }
    pending = pull(force, stage).finally(() => {
      pending = undefined;
    });
    await pending;
  };
}
