import assert from "node:assert/strict";

// Check the actual publishable Node modules, not Bun's compatibility layer.
const { createDatabase } = await import(
  new URL(`${process.argv[2] ?? "../dist"}/server/db/index.js`, import.meta.url).href
);
const { createApp } = await import(
  new URL(`${process.argv[2] ?? "../dist"}/server/index.js`, import.meta.url).href
);
const plugin = await import(
  new URL(`${process.argv[2] ?? "../dist"}/plugin/index.js`, import.meta.url).href
);
assert.equal(typeof plugin.apply, "function");
assert.ok(plugin.inject.includes("webServer"));
const database = await createDatabase(":memory:");
try {
  assert.equal(database.runtime, "node");
  const app = createApp({ database });
  const response = await app.request("/sky-canvas/api/canvases", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Node smoke" }),
  });
  assert.equal(response.status, 201);
  const value = await response.json();
  assert.equal(value.item.name, "Node smoke");
  assert.equal((await (await app.request("/sky-canvas/api/canvases")).json()).items.length, 1);
  const form = new FormData();
  form.set("file", new File(["# Node archive"], "内容", { type: "application/octet-stream" }));
  form.set("kind", "markdown");
  const uploaded = await app.request("/sky-canvas/api/assets", { method: "POST", body: form });
  assert.equal(uploaded.status, 201);
  const { item: asset } = await uploaded.json();
  const placed = await app.request(
    `/sky-canvas/api/canvases/${value.item.id}/assets/${asset.assetId}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    },
  );
  assert.equal(placed.status, 201);
  const exported = await app.request(`/sky-canvas/api/canvases/${value.item.id}/archive`);
  assert.equal(exported.status, 200);
  const backup = new FormData();
  backup.set(
    "file",
    new File([await exported.arrayBuffer()], "node.skycanvas.zip", { type: "application/zip" }),
  );
  const imported = await app.request("/sky-canvas/api/archives", { method: "POST", body: backup });
  assert.equal(imported.status, 201);
  assert.equal((await imported.json()).canvasName, "Node smoke 2");
  assert.equal((await (await app.request("/sky-canvas/api/assets")).json()).assets.length, 2);
  const root = process.argv[2] ?? "../dist";
  const load = (path: string) => import(new URL(root + "/" + path, import.meta.url).href);
  const { callCanvasAgent } = await load("server/features/canvases/agent.js");
  const written = await callCanvasAgent(database, value.item.id, "canvas.write", {
    type: "create",
    nodes: [
      { type: "markdown", content: "# Node tools" },
      { type: "text", content: "A" },
      { type: "text", content: "B" },
    ],
  });
  assert.equal(written.ok, true);
  assert.equal(
    (await callCanvasAgent(database, value.item.id, "canvas.write", { type: "tidy" })).ok,
    true,
  );
  const { PlaybookStore } = await load("server/features/playbooks/store.js");
  const store = new PlaybookStore(database);
  const saved = await store.edit({ op: "create", name: "Node playbook", body: "Node steps" });
  const found = await store.search({ ids: [saved.id] });
  assert.equal(found.items[0].body, "Node steps");
  await store.edit({ op: "delete", id: saved.id });
  console.log("Node canvas import + tidy + playbook tools passed");
  console.log("Node 24 SQLite + Hono smoke passed");
  console.log("Node asset storage + ZIP roundtrip passed");
} finally {
  database.close();
}
