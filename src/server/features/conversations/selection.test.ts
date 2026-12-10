import { describe, expect, it } from "bun:test";
import type { BoardDocument } from "pixiboardjs/core";
import { SelectionRegistry, selectionContext } from "./selection.js";

describe("node information context", () => {
  it("keeps sessions isolated, expires disconnected views and does not let old cleanup delete a new lease", () => {
    let now = 0;
    const registry = new SelectionRegistry(() => now);
    registry.set("old", { sessionId: "a", canvasId: "board", nodeIds: ["a"] });
    registry.set("other", { sessionId: "b", canvasId: "board", nodeIds: ["b"] });
    registry.set("new", { sessionId: "a", canvasId: "board", nodeIds: ["c"] });
    registry.delete("old");
    expect(registry.get("a")?.nodeIds).toEqual(["c"]);
    expect(registry.get("b")?.nodeIds).toEqual(["b"]);
    expect(registry.get("missing")).toBeUndefined();
    now = 45_001;
    expect(registry.get("a")).toBeUndefined();
  });
  it("only includes selected authoritative nodes within the budget, never fetches binary assets", () => {
    const doc: BoardDocument = {
      schemaVersion: 1,
      revision: 8,
      assets: [{ id: "secret", kind: "image" }],
      nodes: ["yes", "no", "large"].map((id) => ({
        id,
        type: "text",
        typeVersion: 1,
        x: 0,
        y: 0,
        width: 200,
        height: 200,
        rotation: 0,
        zIndex: 0,
        props: { text: id === "large" ? "X".repeat(30_000) : id },
      })),
    };
    const result = selectionContext("board", doc, ["yes", "large"]);
    expect(result.length).toBeLessThan(24_100);
    const data = JSON.parse(result.slice(result.indexOf("\n") + 1));
    expect(data.nodes.map((node: { id: string }) => node.id)).toEqual(["yes"]);
    expect(data.revision).toBe(8);
    expect(data.truncated).toBe(true);
    expect(result).not.toContain("secret");
    expect(result).not.toContain('"id":"no"');
  });
});

it("preferences are appended after the selection data and omitted when empty", () => {
  const doc = { revision: 1, viewport: { scale: 1, offset: { x: 0, y: 0 } }, nodes: [] } as never;
  expect(selectionContext("board", doc, [], 24_000, "回复用中文")).toContain(
    "\n\nUser preferences:\n回复用中文",
  );
  expect(selectionContext("board", doc, [], 24_000, "")).not.toContain("User preferences");
});
