import { afterEach, expect, test } from "bun:test";
import { createPixiBoard, type PixiBoard } from "pixiboardjs";
import { type CanvasDatabase, createDatabase } from "../../../../server/db/index.ts";
import { canvases } from "../../../../server/db/schema.ts";
import { callCanvasAgent } from "../../../../server/features/canvases/agent.ts";
import { createApp } from "../../../../server/index.ts";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { holdOperation, useFeedback } from "../feedback.ts";
import { syncBoard } from "./sync.ts";

const originals = { fetch: globalThis.fetch, window: globalThis.window };
let board: PixiBoard;
let database: CanvasDatabase;
let sync: Awaited<ReturnType<typeof syncBoard>> | undefined;
afterEach(async () => {
  useFeedback.setState({ operation: undefined });
  await sync?.dispose();
  sync = undefined;
  await board?.destroy();
  database?.close();
  globalThis.fetch = originals.fetch;
  globalThis.window = originals.window;
});

test("a locked board takes no remote changes; unlocking reconciles the whole batch at once", async () => {
  database = await createDatabase(":memory:");
  await database.write(async (tx) => {
    await tx
      .insert(canvases)
      .values({ id: "board", name: "board", nameKey: "board", createdAt: "now", updatedAt: "now" });
  });
  const app = createApp({ database });
  globalThis.window = new EventTarget() as unknown as Window & typeof globalThis;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
    app.request(String(input), init)) as typeof fetch;
  board = await createPixiBoard({ headless: true, core: { nodeTypes: createNodeTypeRegistry() } });
  await board.ready;
  sync = await syncBoard(board, "board", () => {});
  const release = holdOperation("agent-import", "导入", "进行中");
  const written = await callCanvasAgent(database, "board", "canvas.write", {
    type: "create",
    nodes: [
      { type: "text", content: "a" },
      { type: "text", content: "b" },
    ],
  });
  expect(written.ok).toBe(true);
  const ids = (written as { data: { nodes: { id: string }[] } }).data.nodes.map((n) => n.id);
  await sync.refresh();
  expect(ids.some((id) => board.nodes.get(id))).toBe(false);
  release();
  await sync.refresh();
  expect(ids.every((id) => board.nodes.get(id))).toBe(true);
});
