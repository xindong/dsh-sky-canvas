import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { CanvasDatabase } from "../../db/index.js";

const COALESCE_MS = 40;
const HEARTBEAT_MS = 20_000;

/** One SSE stream: a coalesced `changed` event after any committed write, plus keep-alives. */
export function createEventRoutes(database: CanvasDatabase) {
  return new Hono().get("/events", (c) =>
    streamSSE(c, async (stream) => {
      if (database.changes.isClosed) return;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let finish!: () => void;
      const done = new Promise<void>((resolve) => {
        finish = resolve;
      });
      const off = database.changes.subscribe(() => {
        if (database.changes.isClosed) return finish();
        if (timer) return;
        timer = setTimeout(() => {
          timer = undefined;
          void stream.writeSSE({ event: "changed", data: "{}" }).catch(finish);
        }, COALESCE_MS);
      });
      const heartbeat = setInterval(
        () => void stream.write(": keep-alive\n\n").catch(finish),
        HEARTBEAT_MS,
      );
      stream.onAbort(finish);
      await stream.writeSSE({ event: "ready", data: "{}" });
      await done;
      off();
      clearInterval(heartbeat);
      clearTimeout(timer);
    }),
  );
}
