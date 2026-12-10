import { afterEach, expect, test } from "bun:test";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { callCanvasAgent } from "./agent.js";
import { createImportingRoutes, hasImportSources, ImportTracker } from "./importing.js";

let database: CanvasDatabase;
afterEach(() => database?.close());

test("tracker counts overlapping imports per canvas and release is idempotent", () => {
  const tracker = new ImportTracker();
  const a = tracker.begin("c1");
  const b = tracker.begin("c1");
  tracker.begin("c2");
  expect([tracker.count("c1"), tracker.count("c2"), tracker.count("zz")]).toEqual([2, 1, 0]);
  a();
  a();
  expect(tracker.count("c1")).toBe(1);
  b();
  expect(tracker.count("c1")).toBe(0);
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
  const routes = createImportingRoutes(imports);
  const count = async () => (await (await routes.request("/canvases/c1/importing")).json()).count;
  const ok = callCanvasAgent(
    database,
    "c1",
    "canvas.write",
    { type: "create", nodes: [{ type: "markdown", content: "# 文档" }] },
    undefined,
    undefined,
    imports,
  );
  expect(await count()).toBe(1);
  expect(await ok).toMatchObject({ ok: true });
  expect(await count()).toBe(0);
  await expect(
    callCanvasAgent(
      database,
      "c1",
      "canvas.write",
      { type: "create", nodes: [{ type: "image", source: { type: "bogus" } }] },
      undefined,
      undefined,
      imports,
    ),
  ).rejects.toThrow();
  expect(await count()).toBe(0);
});
