import { expect, test } from "bun:test";
import { composerHints, exampleAt, groupOf } from "./hints.ts";

test("hints follow the selected node types", () => {
  expect(groupOf("markdown")).toBe("text");
  expect(groupOf("pdf")).toBe("file");
  expect(composerHints(["image"]).lead).toBe("试试：");
  expect(composerHints(["image", "image"]).lead).toContain("2 个节点");
  expect(composerHints(["image", "text"]).examples).toContain("按主题分组");
  expect(composerHints([], { empty: true, locale: "en" }).examples.length).toBeGreaterThan(0);
  expect(composerHints([]).examples).toEqual([]);
});

test("examples wrap around and are absent when there are none", () => {
  const hints = composerHints(["audio"]);
  expect(exampleAt(hints, hints.examples.length)).toBe(hints.examples[0]);
  expect(exampleAt(hints, -1)).toBe(hints.examples.at(-1));
  expect(exampleAt(composerHints([]), 3)).toBeUndefined();
});
