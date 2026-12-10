import { afterEach, expect, test } from "bun:test";
import { createPixiBoard, type PixiBoard } from "pixiboardjs";
import { type CanvasDatabase, createDatabase } from "../../../../server/db/index.ts";
import { canvases } from "../../../../server/db/schema.ts";
import { createApp } from "../../../../server/index.ts";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { syncBoard } from "./sync.ts";

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;
const originalStorage = globalThis.sessionStorage;
let board: PixiBoard;
let database: CanvasDatabase;
let sync: Awaited<ReturnType<typeof syncBoard>> | undefined;
afterEach(async () => {
  await sync?.dispose();
  sync = undefined;
  await board?.destroy();
  database?.close();
  globalThis.fetch = originalFetch;
  globalThis.window = originalWindow;
  globalThis.sessionStorage = originalStorage;
});

async function setup() {
  database = await createDatabase(":memory:");
  await database.write(async (tx) => {
    await tx
      .insert(canvases)
      .values({ id: "board", name: "board", nameKey: "board", createdAt: "now", updatedAt: "now" });
  });
  const app = createApp({ database });
  globalThis.window = new EventTarget() as unknown as Window & typeof globalThis;
  const storage = new Map<string, string>();
  globalThis.sessionStorage = {
    setItem: (key: string, value: string) => storage.set(key, value),
  } as unknown as Storage;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
    app.request(String(input), init)) as typeof fetch;
  board = await createPixiBoard({ headless: true, core: { nodeTypes: createNodeTypeRegistry() } });
  await board.ready;
  const errors: string[] = [];
  sync = await syncBoard(board, "board", (text) => errors.push(text));
  return { app, errors, storage };
}

test("real SDK loads the server document and persists edits before disposal", async () => {
  const { app, errors } = await setup();
  await board.nodes.create({
    id: "note",
    type: "text",
    x: 0,
    y: 0,
    width: 200,
    height: 160,
    props: { text: "真实 SDK" },
  });
  await sync?.flush();
  board.transaction(
    "Edit text",
    () => {
      board.nodes.update("note", { props: { text: "编辑后的正文" } });
    },
    { origin: "ui", coalesceKey: "text-edit:note:1" },
  );
  await sync?.dispose();
  sync = undefined;
  const response = await app.request("/sky-canvas/api/canvases/board/document");
  expect((await response.json()).document.nodes[0].props.text).toBe("编辑后的正文");
  expect(errors.filter(Boolean)).toEqual([]);
});

test("when both sides changed the same node, the local board is kept with a recovery snapshot", async () => {
  const { app, errors, storage } = await setup();
  await board.nodes.create({
    id: "local",
    type: "text",
    x: 0,
    y: 0,
    width: 200,
    height: 160,
    props: { text: "base" },
  });
  await sync?.flush();
  board.transaction(
    "Edit",
    () => board.nodes.update("local", { props: { text: "不能丢" } } as never),
    { origin: "ui" },
  );
  const current = (await (await app.request("/sky-canvas/api/canvases/board/document")).json())
    .document;
  current.nodes[0].props.text = "别人改的";
  await app.request("/sky-canvas/api/canvases/board/document", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ baseRevision: current.revision, document: current }),
  });
  await sync?.flush();
  expect(errors.some((text) => text.includes("并发修改"))).toBe(true);
  expect(board.nodes.get("local")?.props).toMatchObject({ text: "不能丢" });
  expect(storage.get("sky-canvas:recovery:board")).toContain("不能丢");
});

test("disposal drains edits made during an in-flight save and persists the viewport", async () => {
  const { app } = await setup();
  if (!sync) throw new Error("Sync initialization failed");
  const activeSync = sync;
  await board.nodes.create({
    id: "note",
    type: "text",
    x: 0,
    y: 0,
    width: 200,
    height: 160,
    props: { text: "first" },
  });
  let release!: () => void;
  let started!: () => void;
  const waiting = new Promise<void>((resolve) => {
    started = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const request = globalThis.fetch;
  let held = false;
  globalThis.fetch = (async (input, init) => {
    const response = await request(input, init);
    if (init?.method === "PUT" && !held) {
      held = true;
      started();
      await gate;
    }
    return response;
  }) as typeof fetch;
  const first = activeSync.flush();
  await waiting;
  board.transaction("Late edit", () => board.nodes.update("note", { props: { text: "last" } }));
  board.viewport.set({ offset: { x: 24, y: 38 }, scale: 1.25 });
  const disposing = activeSync.dispose();
  release();
  await Promise.all([first, disposing]);
  sync = undefined;
  const { document } = await (await app.request("/sky-canvas/api/canvases/board/document")).json();
  expect(document.nodes[0].props.text).toBe("last");
  expect(document.viewport).toEqual({ offset: { x: 24, y: 38 }, scale: 1.25 });
});

test("another writer's changes apply node by node: selection kept, no history, no echo", async () => {
  const { app, errors } = await setup();
  await board.nodes.create({
    id: "mine",
    type: "text",
    x: 0,
    y: 0,
    width: 200,
    height: 160,
    props: { text: "本地" },
  });
  await sync?.flush();
  board.selection.set(["mine"]);
  board.history.clear();
  const added: string[] = [];
  board.on("change", (event) => {
    if (event.changeSet.origin === "remote") added.push(...(event.changeSet.addedNodeIds ?? []));
  });
  const { document } = await (await app.request("/sky-canvas/api/canvases/board/document")).json();
  const agent = {
    ...document,
    nodes: [
      ...document.nodes,
      { ...document.nodes[0], id: "agent", x: 400, props: { text: "Agent 写入" } },
    ],
  };
  const put = await app.request("/sky-canvas/api/canvases/board/document", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ baseRevision: document.revision, document: agent }),
  });
  expect(put.status).toBe(200);
  await sync?.refresh();
  expect(board.nodes.get("agent")).toBeDefined();
  expect(board.selection.get()).toEqual(["mine"]);
  expect(added).toEqual(["agent"]);
  expect(board.history.canUndo?.() ?? false).toBe(false);
  expect(errors.filter(Boolean)).toEqual([]);
});
