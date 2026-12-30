import { describe, expect, test } from "bun:test";
import { planTidyMoves, type TidyNodeLike, tidyLayout } from "./tidy.ts";

const node = (id: string, width: number, height: number, x = 0, y = 0): TidyNodeLike => ({
  id,
  type: "image",
  x,
  y,
  width,
  height,
});
const area = { x: 40, y: 64, width: 1000, height: 560 };
const onGrid = (value: number, step: number) =>
  Math.abs(value / step - Math.round(value / step)) < 1e-9;

describe("planTidyMoves with frames and edges", () => {
  test("aligns nodes on 12px grid, preserves DAG source-to-target order, and skips locked/hidden", () => {
    const list = [
      node("a", 200, 100, 23, 31),
      node("b", 200, 100, 500, 400),
      { ...node("locked", 100, 100), locked: true },
      { ...node("hidden", 100, 100), visible: false },
    ];
    const moves = planTidyMoves(list, { edges: [{ source: "a", target: "b" }], area });
    expect(moves.map((m) => m.id).sort()).toEqual(["a", "b"]);
    const aTo = moves.find((m) => m.id === "a")?.to;
    const bTo = moves.find((m) => m.id === "b")?.to;
    if (!aTo || !bTo) throw Error("missing moves");
    expect(aTo.x).toBeLessThan(bTo.x);
    for (const m of moves) {
      expect(onGrid(m.to.x, 12)).toBe(true);
      expect(onGrid(m.to.y, 12)).toBe(true);
    }
    expect(tidyLayout(list.slice(0, 2), area).step).toBe(12);
  });

  test("moves whole frames atomically on whole-canvas and cross-frame tidy, and tidies inside a single frame", () => {
    const list: TidyNodeLike[] = [
      { ...node("f1", 800, 800), type: "frame" },
      { ...node("a", 100, 80, 120, 900), parentId: "f1" },
      { ...node("b", 100, 80, 345, 910), parentId: "f1" },
      { ...node("f2", 900, 700), type: "frame" },
      { ...node("c", 100, 80, 720, 950), parentId: "f2" },
    ];
    for (const targetIds of [undefined, ["a", "c"], ["f1", "a", "f2"]]) {
      const moves = planTidyMoves(list, { targetIds, area });
      const pos = (id: string) => {
        const hit = moves.find((m) => m.id === id);
        if (!hit) throw Error(`missing ${id}`);
        return hit.to;
      };
      expect(moves).toHaveLength(5);
      expect(pos("a")).toEqual({ x: pos("f1").x + 24, y: pos("f1").y + 88 });
      expect(pos("b")).toEqual({ x: pos("a").x + 225, y: pos("a").y + 10 });
      expect(pos("c")).toEqual({ x: pos("f2").x + 24, y: pos("f2").y + 88 });
    }
    for (const options of [{ frameId: "f1" }, { targetIds: ["a", "b"] }]) {
      expect(
        planTidyMoves(list, options)
          .map((m) => m.id)
          .sort(),
      ).toEqual(["a", "b"]);
    }
    expect(planTidyMoves(list, { frameId: "f2" })).toEqual([]);
  });
});
