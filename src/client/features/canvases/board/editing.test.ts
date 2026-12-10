import { expect, test } from "bun:test";
import type { PixiBoard } from "pixiboardjs";
import { nudgeSelection, nudgeStep, restoreAspectRatio, tidyBoard } from "./editing.ts";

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
