import { expect, test } from "bun:test";
import { bezierBounds, edgeBezier, isNodeVisible, overlaps, snapOf } from "./geometry.ts";
import { easeDissolve, easeMaterialize, easeShrink } from "./params.ts";

test("easings are monotonic and pinned to 0 and 1", () => {
  for (const ease of [easeDissolve, easeShrink, easeMaterialize]) {
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    let previous = 0;
    for (let t = 0.05; t < 1; t += 0.05) {
      const value = ease(t);
      expect(value).toBeGreaterThanOrEqual(previous);
      previous = value;
    }
  }
});

test("edge bezier runs from the source's right edge to the target's left edge", () => {
  const source = snapOf({ id: "a", x: 0, y: 0, width: 100, height: 60 });
  const target = snapOf({ id: "b", x: 400, y: 100, width: 100, height: 60 });
  const bezier = edgeBezier(source, target);
  expect(bezier.a).toEqual({ x: 100, y: 30 });
  expect(bezier.d).toEqual({ x: 400, y: 130 });
  const box = bezierBounds(bezier);
  expect(box.minX).toBe(100);
  expect(box.maxX).toBeGreaterThanOrEqual(400);
});

test("visibility culling keeps near nodes and drops far ones", () => {
  const view = { minX: 0, minY: 0, maxX: 800, maxY: 600 };
  expect(isNodeVisible({ x: 700, y: 500, width: 200, height: 200 }, view)).toBe(true);
  expect(isNodeVisible({ x: 5000, y: 5000, width: 100, height: 100 }, view)).toBe(false);
  expect(overlaps({ minX: 10, minY: 10, maxX: 20, maxY: 20 }, view)).toBe(true);
  expect(overlaps({ minX: 900, minY: 10, maxX: 950, maxY: 20 }, view)).toBe(false);
});
