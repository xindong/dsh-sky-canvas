import { afterEach, expect, test } from "bun:test";
import { createPixiBoard, type PixiBoard } from "pixiboardjs";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { reflow } from "./reflow.ts";
import { MAX_SCALE, MIN_SCALE, restoreViewport, withUsableViewport, zoomBy } from "./viewport.ts";

let board: PixiBoard | undefined;
afterEach(async () => {
  await board?.destroy();
  board = undefined;
});
const host = { clientWidth: 1200, clientHeight: 800 } as HTMLElement;

test("an imported batch is laid out as one grid-aligned block from the anchor, outside history", async () => {
  board = await createPixiBoard({ headless: true, core: { nodeTypes: createNodeTypeRegistry() } });
  await board.ready;
  const ids = ["a", "b", "c", "d"];
  for (const [i, id] of ids.entries())
    await board.nodes.create({
      id,
      type: "text",
      x: 5000 + i * 7, // the server's first, overlapping placement
      y: 5000,
      width: 320,
      height: 200,
      props: { text: id },
    } as never);
  const before = board.history.canUndo?.() ?? undefined;
  reflow(board, ids, host, { x: 103, y: 205 });
  const nodes = ids.map((id) => board?.nodes.get(id)).filter((n) => n !== undefined);
  // starts at the anchor snapped to the grid, nodes no longer overlap, tidy keeps them in one block
  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  expect(minX % 12).toBe(0); // the tidy grid
  expect(Math.abs(minX - 103)).toBeLessThan(12);
  expect(Math.abs(minY - 205)).toBeLessThan(12);
  for (const a of nodes)
    for (const b of nodes)
      if (a.id < b.id)
        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        ).toBe(true);
  expect(Math.max(...nodes.map((n) => n.x + n.width)) - minX).toBeLessThan(1500);
  if (before !== undefined) expect(board.history.canUndo?.()).toBe(before);
});

test("a single imported node is left where it is", async () => {
  board = await createPixiBoard({ headless: true, core: { nodeTypes: createNodeTypeRegistry() } });
  await board.ready;
  await board.nodes.create({
    id: "solo",
    type: "text",
    x: 33,
    y: 44,
    width: 200,
    height: 100,
    props: { text: "x" },
  } as never);
  reflow(board, ["solo"], host, { x: 0, y: 0 });
  expect(board.nodes.get("solo")).toMatchObject({ x: 33, y: 44 });
});

test("zoom stays inside the accepted range and a saved view outside it is not restored", async () => {
  board = await createPixiBoard({ headless: true, core: { nodeTypes: createNodeTypeRegistry() } });
  await board.ready;
  const at = { x: 100, y: 100 };
  for (let i = 0; i < 80; i++) zoomBy(board, at, 0.5);
  expect(board.viewport.get().scale).toBeGreaterThanOrEqual(MIN_SCALE - 1e-9);
  for (let i = 0; i < 80; i++) zoomBy(board, at, 2);
  expect(board.viewport.get().scale).toBeLessThanOrEqual(MAX_SCALE + 1e-9);
  await board.nodes.create({
    id: "n",
    type: "text",
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    props: { text: "x" },
  } as never);
  restoreViewport(board, {
    ...board.document.toJSON(),
    viewport: { offset: { x: 0, y: 0 }, scale: 0.00025 },
  } as never);
  expect(board.viewport.get().scale).toBeGreaterThan(0.001); // fitted, not the saved 0.00025
  const sane = {
    schemaVersion: 1,
    revision: 0,
    nodes: [],
    assets: [],
    viewport: { offset: { x: 1, y: 2 }, scale: 2 },
  } as never;
  expect(withUsableViewport(sane)).toBe(sane);
  expect(
    withUsableViewport({
      ...(sane as object),
      viewport: { offset: { x: 0, y: 0 }, scale: 0.00025 },
    } as never).viewport,
  ).toBeUndefined();
});
