import { expect, test } from "bun:test";
import type { PixiBoard } from "pixiboardjs";
import { createBoardCore } from "pixiboardjs/core";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { nudgeSelection, nudgeStep, restoreAspectRatio, tidyBoard } from "./editing.ts";
import { hitNode } from "./pointer.ts";
import { escapeSelectionLevel, sameLevelNodes, sameLevelSelection } from "./selectionLevel.ts";

type N = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  props?: Record<string, unknown>;
  locked?: boolean;
};
function fake(nodes: N[], selection: string[] = []) {
  const board = {
    nodes: {
      list: () => nodes,
      get: (id: string) => nodes.find((n) => n.id === id),
      update: (id: string, patch: Partial<N>) =>
        Object.assign(nodes.find((n) => n.id === id) as N, patch),
    },
    selection: { get: () => selection },
    connections: { list: () => [] },
    viewport: { fitNodes: () => {} },
    motion: { reduced: () => true },
    transaction: (_name: string, run: () => void) => run(),
  };
  return { board: board as unknown as PixiBoard, nodes };
}
const node = (id: string, x: number, y: number): N => ({
  id,
  x,
  y,
  width: 100,
  height: 80,
  rotation: 0,
});
test("nudge moves selected unlocked nodes with shift step", () => {
  const a = node("a", 0, 0),
    b = { ...node("b", 5, 5), locked: true };
  const { board } = fake([a, b], ["a", "b"]);
  nudgeSelection(board, nudgeStep(true), 0);
  expect([a.x, b.x]).toEqual([10, 5]);
});
test("restore ratio keeps width and visual center", () => {
  const n = { ...node("a", 0, 0), props: { intrinsicWidth: 200, intrinsicHeight: 100 } };
  const { board } = fake([n]);
  expect(restoreAspectRatio(board, "a")).toBe(true);
  expect([n.width, n.height, n.y]).toEqual([100, 50, 15]);
  expect(restoreAspectRatio(board, "a")).toBe(false);
});
test("tidy needs two nodes and moves the rest onto a grid", () => {
  const host = { clientWidth: 1200, clientHeight: 800 } as HTMLElement;
  expect(tidyBoard(fake([node("a", 3, 7)]).board, host)).toBe(0);
  const { board } = fake([node("a", 3, 7), node("b", 410, 91), node("c", 12, 300)]);
  expect(tidyBoard(board, host)).toBe(3);
});
test("animated tidy pauses saving, restores origin and commits once", async () => {
  const { animateMoves, motion } = await import("./tidyMotion.ts");
  const a = node("a", 0, 0);
  const frames: Array<() => void> = [];
  let now = 0;
  (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame = (
    cb: (t: number) => void,
  ) => {
    frames.push(() => cb(now));
    return 0;
  };
  const real = performance.now;
  performance.now = () => 0;
  const { board } = fake([a]);
  (board as unknown as { motion: { reduced: () => boolean } }).motion.reduced = () => false;
  let commits = 0;
  const done = animateMoves(
    board,
    [{ id: "a", from: { x: 0, y: 0 }, to: { x: 100, y: 0 } }],
    () => {
      commits++;
      a.x = 100;
    },
  );
  expect(motion.nodes).toBe(true);
  now = 260;
  frames.shift()?.();
  expect(a.x).toBeGreaterThan(0);
  expect(a.x).toBeLessThan(100);
  now = 600;
  frames.shift()?.();
  await done;
  performance.now = real;
  expect([motion.nodes, commits, a.x]).toEqual([false, 1, 100]);
});
test("frame nudge moves children, hitNode prefers children, and selection obeys ADR 0028 levels", () => {
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  core.nodes.create({ id: "F", type: "frame", x: 50, y: 50, width: 500, height: 300, zIndex: 10 });
  core.nodes.create({
    id: "c1",
    type: "text",
    parentId: "F",
    x: 100,
    y: 150,
    width: 120,
    height: 80,
    zIndex: 1,
  });
  core.nodes.create({
    id: "c2",
    type: "llm",
    parentId: "F",
    x: 260,
    y: 150,
    width: 120,
    height: 80,
    zIndex: 2,
  });
  core.nodes.create({ id: "r1", type: "text", x: 700, y: 100, width: 120, height: 80, zIndex: 3 });
  const board = core as unknown as PixiBoard;

  expect(hitNode(board, { x: 120, y: 170 })?.id).toBe("c1");
  expect(hitNode(board, { x: 70, y: 70 })?.id).toBe("F");

  expect(sameLevelSelection(board, ["c1", "c2"])).toEqual(["c1", "c2"]);
  expect(sameLevelSelection(board, ["c1", "r1"])).toEqual(["F", "r1"]);

  core.selection.set(["c1"]);
  expect(sameLevelNodes(board)).toEqual(["c1", "c2"]);
  escapeSelectionLevel(board);
  expect(core.selection.get()).toEqual(["F"]);
  expect(sameLevelNodes(board)).toEqual(["F", "r1"]);
  escapeSelectionLevel(board);
  expect(core.selection.get()).toEqual([]);

  core.selection.set(["F"]);
  nudgeSelection(board, 10, 5);
  expect([core.nodes.get("F")?.x, core.nodes.get("c1")?.x, core.nodes.get("c2")?.y]).toEqual([
    60, 110, 155,
  ]);
});

test("renaming a frame with legacy props.name clears stale props.name and displays the new name", async () => {
  const { mediaNode } = await import("../../previews/controls/media-utils.ts");
  const { nodeName } = await import("./labels.ts");
  const { renamePatch } = await import("./rename.ts");
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  core.nodes.create({
    id: "F",
    type: "frame",
    name: "Old",
    x: 0,
    y: 0,
    width: 720,
    height: 400,
    props: { name: "Old", description: "keep" },
  });
  const before = mediaNode(core as unknown as PixiBoard, "F");
  if (!before) throw Error("missing frame");
  core.nodes.update("F", renamePatch(before, "New"));
  const after = mediaNode(core as unknown as PixiBoard, "F");
  if (!after) throw Error("missing frame");
  expect(nodeName(after)).toBe("New");
  expect(after.props).toEqual({ description: "keep" });
});
