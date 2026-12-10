import { afterEach, expect, test } from "bun:test";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { callCanvasAgent } from "./agent.js";
import { hasImportSources, ImportTracker } from "./importing.js";

let database: CanvasDatabase;
afterEach(() => database?.close());

test("tracker counts overlapping imports per canvas, notifies, and release is idempotent", () => {
  const tracker = new ImportTracker();
  const seen: string[] = [];
  tracker.subscribe((id, count) => seen.push(`${id}:${count}`));
  const a = tracker.begin("c1");
  const b = tracker.begin("c1");
  tracker.begin("c2");
  expect(tracker.snapshot()).toEqual({ c1: 2, c2: 1 });
  a();
  a();
  b();
  expect(tracker.snapshot()).toEqual({ c2: 1 });
  expect(seen).toEqual(["c1:1", "c1:2", "c2:1", "c1:1", "c1:0"]);
});

test("only batches that read outside bytes count as imports", () => {
  expect(hasImportSources({ nodes: [{ type: "text", content: "hi" }] })).toBe(false);
  expect(hasImportSources({ nodes: [{ type: "image", source: { type: "url", url: "x" } }] })).toBe(
    true,
  );
  expect(hasImportSources({ nodes: [{ type: "file", path: "a.txt" }] })).toBe(true);
  expect(hasImportSources({ nodes: [{ type: "markdown", content: "# t" }] })).toBe(true);
  expect(hasImportSources({ type: "tidy" })).toBe(false);
});

test("an Agent import holds the lock until the batch is committed, even when it fails", async () => {
  database = await createDatabase(":memory:");
  await database.write(async (tx) => {
    await tx
      .insert(canvases)
      .values({ id: "c1", name: "c1", nameKey: "c1", createdAt: "now", updatedAt: "now" });
  });
  const imports = new ImportTracker();
  const run = (nodes: unknown[]) =>
    callCanvasAgent(
      database,
      "c1",
      "canvas.write",
      { type: "create", nodes },
      undefined,
      undefined,
      imports,
    );
  const ok = run([{ type: "markdown", content: "# 文档" }]);
  expect(imports.count("c1")).toBe(1);
  expect(await ok).toMatchObject({ ok: true });
  expect(imports.count("c1")).toBe(0);
  await expect(run([{ type: "image", source: { type: "bogus" } }])).rejects.toThrow();
  expect(imports.count("c1")).toBe(0);
});
