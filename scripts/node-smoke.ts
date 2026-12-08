import assert from "node:assert/strict";

// Check the actual publishable Node modules, not Bun's compatibility layer.
const { createDatabase } = await import(
  new URL("../dist/server/db/index.js", import.meta.url).href
);
const { createApp } = await import(new URL("../dist/server/index.js", import.meta.url).href);
const plugin = await import(new URL("../dist/plugin/index.js", import.meta.url).href);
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
  console.log("Node 24 SQLite + Hono smoke passed");
} finally {
  database.close();
}
