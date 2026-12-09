import { afterEach, describe, expect, it } from "bun:test";
import { Buffer } from "node:buffer";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { canvases, canvasImages } from "../../db/schema.js";
import { createApp } from "../../index.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
async function setup() {
  database = await createDatabase(":memory:");
  await database.write(async (tx) => {
    await tx
      .insert(canvases)
      .values({ id: "board", name: "画布", nameKey: "画布", createdAt: "now", updatedAt: "now" });
  });
  return createApp({ database });
}
const note = {
  id: "note",
  type: "text",
  typeVersion: 1,
  x: 1,
  y: 2,
  width: 200,
  height: 150,
  rotation: 0,
  zIndex: 0,
  props: { text: "保留这段文字" },
};
const document = { schemaVersion: 1, revision: 0, nodes: [note], assets: [] };
const save = (baseRevision: number, value = document) => ({
  method: "PUT",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ baseRevision, document: value }),
});

describe("authoritative canvas documents", () => {
  it("atomically saves one of two concurrent writers and returns the current revision to the loser", async () => {
    const app = await setup();
    const responses = await Promise.all([
      app.request("/sky-canvas/api/canvases/board/document", save(0)),
      app.request("/sky-canvas/api/canvases/board/document", save(0)),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const body = await (await app.request("/sky-canvas/api/canvases/board/document")).json();
    expect(body.document.revision).toBe(1);
    expect(body.document.nodes[0].props.text).toBe("保留这段文字");
  });
  it("adopts existing images without moving them or removing their bytes", async () => {
    const app = await setup();
    await database.write(async (tx) => {
      await tx.insert(canvasImages).values({
        id: "old",
        canvasId: "board",
        name: "old.png",
        mime: "image/png",
        bytes: Buffer.from([1, 2, 3]),
        x: 100,
        y: 200,
        width: 320,
        height: 240,
        createdAt: "then",
      });
    });
    const path = "/sky-canvas/api/canvases/board/document";
    const first = await (await app.request(path)).json();
    const second = await (await app.request(path)).json();
    expect(first).toEqual(second);
    expect(first.document.nodes[0]).toMatchObject({
      id: "old",
      x: 100,
      y: 200,
      width: 320,
      height: 240,
    });
    expect((await database.read((db) => db.select().from(canvasImages).all()))[0].bytes).toEqual(
      Buffer.from([1, 2, 3]),
    );
  });
  it("rejects duplicate nodes, invalid geometry and missing boards without altering the saved document", async () => {
    const app = await setup();
    expect(
      (
        await app.request(
          "/sky-canvas/api/canvases/board/document",
          save(0, { ...document, nodes: [note, note] }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await app.request(
          "/sky-canvas/api/canvases/board/document",
          save(0, { ...document, nodes: [{ ...note, width: -1 }] }),
        )
      ).status,
    ).toBe(400);
    expect((await app.request("/sky-canvas/api/canvases/missing/document", save(0))).status).toBe(
      404,
    );
    expect(
      (await (await app.request("/sky-canvas/api/canvases/board/document")).json()).document
        .revision,
    ).toBe(0);
  });
  it("renames using the smallest free suffix, excludes itself and removes the document with its canvas", async () => {
    const app = await setup();
    const json = { headers: { "content-type": "application/json" } };
    await app.request("/sky-canvas/api/canvases", {
      ...json,
      method: "POST",
      body: JSON.stringify({ name: "其他" }),
    });
    const patch = (name: string) =>
      app.request("/sky-canvas/api/canvases/board", {
        ...json,
        method: "PATCH",
        body: JSON.stringify({ name }),
      });
    expect((await (await patch("画布")).json()).item.name).toBe("画布");
    expect((await (await patch("其他")).json()).item.name).toBe("其他 2");
    await app.request("/sky-canvas/api/canvases/board/document", save(0));
    expect((await app.request("/sky-canvas/api/canvases/board", { method: "DELETE" })).status).toBe(
      200,
    );
    expect((await app.request("/sky-canvas/api/canvases/board/document")).status).toBe(404);
  });
});
