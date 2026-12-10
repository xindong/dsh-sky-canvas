import { afterEach, expect, test } from "bun:test";
import { Buffer } from "node:buffer";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { assetItems } from "../../db/schema.js";
import { createApp } from "../../index.js";
import { assetContent } from "./content.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
test("multi-format import classifies by MIME/extension, preserves bytes and rolls back missing canvas", async () => {
  database = await createDatabase(":memory:");
  const app = createApp({ database });
  const { item } = await (
    await app.request("/sky-canvas/api/canvases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    })
  ).json();
  const fixtures = [
    ["a.md", "", "markdown"],
    ["a.html", "text/html", "html"],
    ["a.txt", "", "text-file"],
    ["a.pdf", "", "file"],
    ["a.obj", "application/x-tgif", "model"],
    ["a.mp4", "", "video"],
    ["a.wav", "", "audio"],
    ["a.docx", "", "file"],
  ];
  for (const [name, mime, kind] of fixtures) {
    const body = new FormData();
    body.set("file", new File(["sample"], name, { type: mime }));
    const response = await app.request("/sky-canvas/api/canvases/" + item.id + "/import", {
      method: "POST",
      body,
    });
    expect(response.status).toBe(201);
    const { node } = await response.json();
    expect(node.type).toBe(kind);
    const content = await app.request(
      "/sky-canvas/api/assets/" + node.assetRefs.primary.assetId + "/content",
    );
    expect(await content.text()).toBe("sample");
  }
  const before = await database.read((tx) => tx.select().from(assetItems).all());
  const body = new FormData();
  body.set("file", new File(["bad"], "x.txt"));
  expect(
    (await app.request("/sky-canvas/api/canvases/missing/import", { method: "POST", body })).status,
  ).toBe(404);
  expect(await database.read((tx) => tx.select().from(assetItems).all())).toHaveLength(
    before.length,
  );
});
test("media content serves correct partial/suffix ranges and rejects unsatisfiable ranges", async () => {
  const bytes = Buffer.from("0123456789");
  const middle = assetContent(bytes, "video/mp4", "bytes=2-4");
  expect(middle.status).toBe(206);
  expect(await middle.text()).toBe("234");
  expect(middle.headers.get("Content-Range")).toBe("bytes 2-4/10");
  expect(await assetContent(bytes, "audio/wav", "bytes=-3").text()).toBe("789");
  expect(await assetContent(bytes, "video/mp4", "bytes=8-").text()).toBe("89");
  expect(assetContent(bytes, "video/mp4", "bytes=20-30").status).toBe(416);
  expect(assetContent(bytes, "video/mp4", "bytes=3-2").status).toBe(416);
  expect(assetContent(bytes, "video/mp4", "bytes=0-1,4-5").status).toBe(416);
});

test("import honours a finite release point and ignores a bad one", async () => {
  database = await createDatabase(":memory:");
  const app = createApp({ database });
  const { item } = await (
    await app.request("/sky-canvas/api/canvases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    })
  ).json();
  const send = async (x: string) => {
    const body = new FormData();
    body.set("file", new File(["sample"], "a.md"));
    body.set("x", x);
    body.set("y", "-250");
    const response = await app.request("/sky-canvas/api/canvases/" + item.id + "/import", {
      method: "POST",
      body,
    });
    return (await response.json()).node;
  };
  const near = await send("1200");
  expect(near.x).toBe(1200);
  expect(near.y).toBe(-250);
  const bad = await send("abc");
  expect(Number.isFinite(bad.x)).toBe(true);
  expect(bad.x).not.toBe(Number.NaN);
});
