import { afterEach, expect, test } from "bun:test";
import { callCanvasAgent } from "../../../../server/features/canvases/agent.ts";
import { holdOperation, useFeedback } from "../feedback.ts";
import { prepareRemoteMedia } from "./remoteSettle.ts";
import { syncFixture } from "./sync.fixture.ts";

const fixture = syncFixture();
afterEach(fixture.teardown);

async function agentWrites(count: number) {
  const written = await callCanvasAgent(fixture.state.database, "board", "canvas.write", {
    type: "create",
    nodes: Array.from({ length: count }, (_, i) => ({ type: "text", content: `n${i}` })),
  });
  expect(written.ok).toBe(true);
  return (written as { data: { nodes: { id: string }[] } }).data.nodes.map((n) => n.id);
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

test("a pushed document event pulls and applies the Agent's write without polling", async () => {
  const { board } = await fixture.setup();
  const ids = await agentWrites(2);
  expect(ids.some((id) => board.nodes.get(id))).toBe(false);
  fixture.push({ type: "changed", topics: ["canvases"] }); // other topics do not touch the board
  await settle();
  expect(ids.some((id) => board.nodes.get(id))).toBe(false);
  fixture.push({ type: "changed", topics: ["document"] });
  await settle();
  expect(ids.every((id) => board.nodes.get(id))).toBe(true);
});

test("ready (connect or reconnect) reconciles anything missed while disconnected", async () => {
  const { board } = await fixture.setup();
  const ids = await agentWrites(1);
  fixture.push({ type: "ready", importing: {} });
  await settle();
  expect(board.nodes.get(ids[0] as string)).toBeDefined();
});

test("a locked board takes no pushed changes; unlocking reconciles the whole batch at once", async () => {
  const { board, sync } = await fixture.setup();
  const release = holdOperation("agent-import", "导入", "进行中");
  const ids = await agentWrites(2);
  fixture.push({ type: "changed", topics: ["document"] });
  await settle();
  expect(ids.some((id) => board.nodes.get(id))).toBe(false);
  release();
  await sync.refresh();
  expect(ids.every((id) => board.nodes.get(id))).toBe(true);
});

test("events arriving in a burst collapse into pulls, never a pile-up", async () => {
  const { board } = await fixture.setup();
  const ids = await agentWrites(1);
  let reads = 0;
  const original = globalThis.fetch;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) => {
    if (String(input).endsWith("/revision")) reads++;
    return original(input, init);
  }) as typeof fetch;
  for (let i = 0; i < 20; i++) fixture.push({ type: "changed", topics: ["document"] });
  await settle();
  expect(board.nodes.get(ids[0] as string)).toBeDefined();
  expect(reads).toBeLessThanOrEqual(3);
});

test("the live board receives only final positions after the import stage completes", async () => {
  const { board, sync } = await fixture.setup();
  const release = holdOperation("local-import", "导入", "进行中");
  try {
    const ids = await agentWrites(2);
    const first = ids[0] as string;
    const seen: number[] = [];
    const off = board.on("change", () => {
      const node = board.nodes.get(first);
      if (node) seen.push(node.x);
    });
    await sync.refresh(true, async (document) => {
      await settle();
      expect(ids.some((id) => board.nodes.get(id))).toBe(false);
      return {
        ...document,
        nodes: document.nodes.map((node) => (node.id === first ? { ...node, x: 480 } : node)),
      };
    });
    off();
    expect(board.nodes.get(first)?.x).toBe(480);
    expect(seen).toEqual([480]);
    await sync.flush();
  } finally {
    release();
  }
});

test("Agent media remains off the board during preview and first appears with its final size", async () => {
  const previewStarted = Promise.withResolvers<void>();
  const previewFinished = Promise.withResolvers<{ release(): void }>();
  const errors: string[] = [];
  const { board, sync } = await fixture.setup(errors, (board) =>
    prepareRemoteMedia(
      board,
      {
        acquireTexture: async () => {
          previewStarted.resolve();
          return previewFinished.promise as never;
        },
        knownInfo: () => ({ intrinsicWidth: 400, intrinsicHeight: 100 }),
      },
      { clientWidth: 1200, clientHeight: 800 } as HTMLElement,
      () => {},
    ),
  );
  const url = "/sky-canvas/api/canvases/board/document";
  const { document } = await (await fetch(url)).json();
  document.nodes.push({
    id: "asset",
    type: "image",
    typeVersion: 1,
    x: 100,
    y: 200,
    width: 320,
    height: 200,
    rotation: 0,
    zIndex: 0,
    props: {},
    assetRefs: { primary: { assetId: "image", variant: "original" } },
  });
  const write = await fetch(url, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ baseRevision: document.revision, document }),
  });
  expect(write.ok).toBe(true);
  const heights: number[] = [];
  const off = board.on("change", () => {
    const node = board.nodes.get("asset");
    if (node) heights.push(node.height);
  });
  const refresh = sync.refresh();
  try {
    await previewStarted.promise;
    expect(useFeedback.getState().operation).toBeDefined();
    expect(board.nodes.get("asset")).toBeUndefined();
  } finally {
    previewFinished.resolve({ release() {} });
    await refresh;
    off();
  }
  expect(board.nodes.get("asset")).toMatchObject({ x: 100, y: 200, height: 80 });
  expect(heights).toEqual([80]);
  expect(useFeedback.getState().operation).toBeUndefined();
  expect(errors).toEqual([]);
});
