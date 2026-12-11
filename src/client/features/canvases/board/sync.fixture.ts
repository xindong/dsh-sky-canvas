import { createPixiBoard, type PixiBoard } from "pixiboardjs";
import { type CanvasDatabase, createDatabase } from "../../../../server/db/index.ts";
import { canvases } from "../../../../server/db/schema.ts";
import { createApp } from "../../../../server/index.ts";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import type { ClientEvent, EventsStatus } from "../../../lib/events.ts";
import { useFeedback } from "../feedback.ts";
import type { PrepareRemote } from "./remoteSettle.ts";
import { syncBoard } from "./sync.ts";

/** A real SDK board synced against the real Hono app over an in-memory SQLite database. */
export function syncFixture() {
  const originals = { fetch: globalThis.fetch, window: globalThis.window };
  const listeners = new Set<(event: ClientEvent) => void>();
  const events = {
    status: "live" as EventsStatus,
    subscribe(listener: (event: ClientEvent) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const state = {} as {
    board: PixiBoard;
    database: CanvasDatabase;
    sync: Awaited<ReturnType<typeof syncBoard>>;
  };
  return {
    state,
    /** Pretend the server pushed this event. */
    push: (event: ClientEvent) => {
      for (const listener of [...listeners]) listener(event);
    },
    setup: async (errors: string[] = [], prepare?: (board: PixiBoard) => PrepareRemote) => {
      state.database = await createDatabase(":memory:");
      await state.database.write(async (tx) => {
        await tx.insert(canvases).values({
          id: "board",
          name: "board",
          nameKey: "board",
          createdAt: "now",
          updatedAt: "now",
        });
      });
      const app = createApp({ database: state.database });
      globalThis.window = new EventTarget() as unknown as Window & typeof globalThis;
      globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
        app.request(String(input), init)) as typeof fetch;
      state.board = await createPixiBoard({
        headless: true,
        core: { nodeTypes: createNodeTypeRegistry() },
      });
      await state.board.ready;
      state.sync = await syncBoard(
        state.board,
        "board",
        (text) => errors.push(text),
        events,
        prepare?.(state.board),
      );
      return state;
    },
    teardown: async () => {
      useFeedback.setState({ operation: undefined });
      await state.sync?.dispose();
      await state.board?.destroy();
      state.database?.close();
      globalThis.fetch = originals.fetch;
      globalThis.window = originals.window;
      listeners.clear();
    },
  };
}
