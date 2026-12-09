import { afterEach, expect, spyOn, test } from "bun:test";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { callCanvasAgent } from "../canvases/agent.js";
import { loadDocument } from "../canvases/documents.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
test("URL import is fetched before the write queue and is atomic on failure/cancellation", async () => {
  database = await createDatabase(":memory:");
  await database.write(async (tx) => {
    await tx
      .insert(canvases)
      .values({ id: "board", name: "Board", nameKey: "board", createdAt: "now", updatedAt: "now" });
  });
  const fetcher = spyOn(globalThis, "fetch").mockImplementation((async () => {
    // This would deadlock if the downloader ran while holding the DB transaction.
    await database.read((db) => db.select().from(canvases).all());
    return new Response("downloaded original", { headers: { "content-type": "text/plain" } });
  }) as unknown as typeof fetch);
  try {
    expect(
      (
        await callCanvasAgent(database, "board", "canvas.write", {
          type: "create",
          nodes: [{ type: "text-file", source: { type: "url", url: "https://example.org/a.txt" } }],
        })
      ).ok,
    ).toBe(true);
    fetcher.mockImplementation(
      (async () => new Response("no", { status: 404 })) as unknown as typeof fetch,
    );
    await expect(
      callCanvasAgent(database, "board", "canvas.write", {
        type: "create",
        nodes: [{ type: "text-file", source: { type: "url", url: "https://example.org/missing" } }],
      }),
    ).rejects.toThrow("404");
    const controller = new AbortController();
    controller.abort();
    await expect(
      callCanvasAgent(
        database,
        "board",
        "canvas.write",
        { type: "create", nodes: [{ type: "text-file", content: "cancelled" }] },
        controller.signal,
      ),
    ).rejects.toThrow();
    expect((await database.write((tx) => loadDocument(tx, "board")))!.nodes).toHaveLength(1);
  } finally {
    fetcher.mockRestore();
  }
});
