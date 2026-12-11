import { afterEach, expect, test } from "bun:test";
import { Buffer } from "node:buffer";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { topicsOf } from "../../events/topics.js";
import { createApp } from "../../index.js";
import { registerAsset } from "../assets/storage.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
  "base64",
);
async function setup() {
  database = await createDatabase(":memory:");
  const asset = await database.write((tx) =>
    registerAsset(
      tx,
      { name: "test.pdf", kind: "file", mime: "application/pdf" },
      Buffer.from("%PDF"),
    ),
  );
  return { app: createApp({ database }), asset };
}
function form(pageCount = 3, bytes: Uint8Array = png, width = 1) {
  const body = new FormData();
  body.set("file", new File([new Uint8Array(bytes)], "page.png", { type: "image/png" }));
  body.set("meta", JSON.stringify({ width, height: 1, pageCount }));
  return body;
}
test("preview cache isolates pages and renderer revisions, stores metadata and cascades on asset deletion", async () => {
  const { app, asset } = await setup();
  const base = "/sky-canvas/api/assets/" + asset.id;
  expect((await (await app.request(base)).json()).item.name).toBe("test.pdf");
  const path = base + "/preview?key=pdf-pages-r2&page=2";
  expect((await app.request(path)).status).toBe(404);
  expect((await app.request(path, { method: "PUT", body: form() })).status).toBe(200);
  const preview = await app.request(path);
  expect(preview.status).toBe(200);
  expect(JSON.parse(preview.headers.get("X-Sky-Preview-Meta") ?? "{}")).toMatchObject({
    pageCount: 3,
    width: 1,
  });
  expect(Buffer.from(await preview.arrayBuffer())).toEqual(png);
  expect((await app.request(base + "/preview?key=pdf-pages-r2&page=1")).status).toBe(404);
  expect((await app.request(base + "/preview?key=pdf-pages-r3&page=2")).status).toBe(404);
  await app.request("/sky-canvas/api/assets/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ assetIds: [asset.id] }),
  });
  expect((await app.request(path)).status).toBe(404);
});
test("preview upload rejects HTML, false dimensions, malformed metadata, invalid keys/pages and unknown assets", async () => {
  const { app, asset } = await setup();
  const path = "/sky-canvas/api/assets/" + asset.id + "/preview?key=html-page-r1";
  expect(
    (await app.request(path, { method: "PUT", body: form(1, Buffer.from("<script/>")) })).status,
  ).toBe(415);
  expect((await app.request(path, { method: "PUT", body: form(1, png, 2) })).status).toBe(415);
  expect((await app.request(path, { method: "PUT", body: form(0) })).status).toBe(400);
  expect((await app.request(path + "&page=0")).status).toBe(400);
  expect((await app.request(path.replace("html-page-r1", "bad.key"))).status).toBe(400);
  expect(
    (await app.request(path.replace(asset.id, "missing"), { method: "PUT", body: form() })).status,
  ).toBe(404);
});

test("catalog previews fall back in one request and cache writes stay off the assets topic", async () => {
  const { app, asset } = await setup();
  const base = `/sky-canvas/api/assets/${asset.id}/preview?`;
  const path = base + "key=library-r1&fallback=pdf-pages-r2";
  expect((await app.request(path)).status).toBe(204);
  await app.request(base + "key=pdf-pages-r2", { method: "PUT", body: form() });
  expect((await app.request(path)).headers.get("X-Sky-Preview-Key")).toBe("pdf-pages-r2");
  await app.request(base + "key=library-r1", { method: "PUT", body: form() });
  expect((await app.request(path)).headers.get("X-Sky-Preview-Key")).toBe("library-r1");
  expect(topicsOf(["asset_previews"])).toEqual([]);
  expect(topicsOf(["asset_previews", "asset_items"])).toEqual(["assets"]);
});
