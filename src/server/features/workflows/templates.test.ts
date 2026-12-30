import { expect, test } from "bun:test";
import { frameLinks } from "../../../shared/board/flow-links.js";
import { createApp } from "../../index.js";
import { assetRecord, registerAsset } from "../assets/storage.js";
import { loadDocument } from "../canvases/documents.js";
import { png } from "../generation/fixture.js";
import { confirm, finish, fixture, scope } from "./fixture.js";
import { Templates } from "./templates.js";

async function library() {
  const base = await fixture();
  const { workflows: w } = base;
  const t = new Templates(w.db);
  const app = createApp({ workflows: w, database: w.db });
  const post = (path: string, body: unknown) =>
    app.request("/sky-canvas/api/" + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const remove = async (id: string) => (await post("assets/delete", { assetIds: [id] })).json();
  return { ...base, w, t, post, remove };
}

test("template copies from a completed run are independent drafts with remapped internal edges", async () => {
  const { w, t, requests, post, edit, remove } = await library();
  const run = await finish(w, (await w.confirm(confirm(await w.preview(scope)))).id);
  expect(run.status).toBe("succeeded");
  const asset = run.steps[2].asset;
  if (!asset) throw Error("fixture");
  const response = await post("workflows/templates", { ...scope, name: "  Sketch  " });
  expect(response.status).toBe(200);
  const item = (await t.list())[0];
  expect(item.name).toBe("Sketch");
  const inserts = await Promise.all([1, 2].map(() => t.expand({ id: item.id, canvasId: "b" })));
  expect(inserts.map((i) => i.revision)).toEqual([1, 2]);
  const doc = await w.db.write((tx) => loadDocument(tx, "b"));
  if (!doc) throw Error("missing");
  expect(doc.assets).toHaveLength(0);
  expect(doc.nodes).toHaveLength(10);
  expect(new Set(doc.nodes.map((n) => n.id)).size).toBe(10);
  const edges = frameLinks(doc);
  expect(edges).toHaveLength(6);
  for (const { frameId } of inserts) {
    const children = doc.nodes.filter((n) => n.parentId === frameId);
    const ids = children.map((n) => n.id);
    expect(children).toHaveLength(4);
    expect(edges.filter((e) => ids.includes(e.source) && ids.includes(e.target))).toHaveLength(3);
    const llm = children.find((n) => n.type === "llm");
    expect(llm?.props).toMatchObject({ status: "idle", output: "", prompt: "describe" });
    for (const n of children) {
      expect(n.props).not.toHaveProperty("runId");
      expect(n.props).not.toHaveProperty("generationId");
      expect(n.assetRefs?.primary).toBeUndefined();
    }
    const plan = await w.preview({ canvasId: "b", frameId });
    expect(plan.steps.map((s) => s.state)).toEqual(["input", "pending", "pending", "pending"]);
    expect(plan.steps[2].prompt).toBe("first");
  }
  await edit((d) => {
    d.nodes = [];
    d.assets = [];
    d.metadata = {};
  });
  expect(await remove(asset)).toEqual({ deleted: [], blocked: [asset] });
  expect(requests).toHaveLength(2);
});

test("template-only image survives cleanup and expands even after the original canvas is emptied", async () => {
  const { w, t, edit, remove, requests } = await library();
  const asset = await w.db.write((tx) =>
    registerAsset(
      tx,
      { kind: "image", name: "test.png", mime: "image/png" },
      Buffer.from(png, "base64"),
    ),
  );
  await edit((doc) => {
    doc.assets.push(assetRecord(asset));
    doc.nodes.push({
      ...doc.nodes[1],
      id: "source",
      type: "image",
      props: {},
      assetRefs: { primary: { assetId: asset.id, variant: "original" } },
    });
  });
  const item = await t.save({ ...scope, name: "Photo" });
  await edit((d) => {
    d.nodes = [];
    d.assets = [];
    d.metadata = {};
  });
  expect(await remove(asset.id)).toEqual({ deleted: [], blocked: [asset.id] });
  await t.expand({ id: item.id, canvasId: "a" });
  const doc = await w.db.write((tx) => loadDocument(tx, "a"));
  expect(doc?.assets.map((a) => a.id)).toEqual([asset.id]);
  expect(doc?.nodes.find((n) => n.type === "image")?.assetRefs?.primary.assetId).toBe(asset.id);
  await t.remove({ id: item.id });
  expect(await remove(asset.id)).toEqual({ deleted: [], blocked: [asset.id] });
  await edit((d) => {
    d.nodes = [];
    d.assets = [];
    d.metadata = {};
  });
  expect(await remove(asset.id)).toEqual({ deleted: [asset.id], blocked: [] });
  expect(requests).toHaveLength(0);
});

test("rejects external graph payloads, missing frames and deleted templates without changing the target", async () => {
  const { t, post, w } = await library();
  expect((await post("workflows/templates", { ...scope, name: "X", graph: {} })).status).toBe(400);
  expect((await post("workflows/templates", { ...scope, name: " " })).status).toBe(400);
  await expect(t.save({ ...scope, frameId: "note", name: "X" })).rejects.toThrow();
  const { id } = await t.save({ ...scope, name: "test" });
  await t.remove({ id });
  await expect(t.expand({ id, canvasId: "b" })).rejects.toThrow("missing_template");
  expect((await w.db.write((tx) => loadDocument(tx, "b")))?.revision).toBe(0);
});
