import assert from "node:assert/strict";

// Check the actual publishable Node modules, not Bun's compatibility layer.
const { createDatabase } = await import(
  new URL(`${process.argv[2] ?? "../dist"}/server/db/index.js`, import.meta.url).href
);
const { createApp } = await import(
  new URL(`${process.argv[2] ?? "../dist"}/server/index.js`, import.meta.url).href
);
const { WorkbenchCommands } = await import(
  new URL(`${process.argv[2] ?? "../dist"}/server/features/workbench/commands.js`, import.meta.url)
    .href
);
const plugin = await import(
  new URL(`${process.argv[2] ?? "../dist"}/plugin/index.js`, import.meta.url).href
);
assert.equal(typeof plugin.apply, "function");
assert.ok(plugin.inject.includes("webServer"));
const database = await createDatabase(":memory:");
try {
  assert.equal(database.runtime, "node");
  const commands = new WorkbenchCommands();
  const app = createApp({ database, commands });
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
  const { authorFlow } = await load("server/features/workflows/author.js");
  const { inspectFlows } = await load("server/features/workflows/inspect.js");
  const flow = (args: object) =>
    authorFlow(database, value.item.id, { type: "flow", ...args }, AbortSignal.timeout(5000));
  const graph = await flow({
    op: "create",
    name: "Node frame",
    steps: [
      { ref: "note", kind: "text", text: "Bird" },
      { ref: "writer", kind: "llm", prompt: "Describe", from: ["note"] },
    ],
  });
  const template = await flow({ op: "save", frameId: graph.frameId });
  assert.equal(
    (await inspectFlows(database, { type: "flows", id: template.id })).item.graph.edges.length,
    1,
  );
  const copy = await flow({ op: "deploy", flowId: template.id });
  assert.notEqual(copy.frameId, graph.frameId);
  assert.equal(
    (await callCanvasAgent(database, value.item.id, "canvas.read", { type: "map" })).data.flows
      .length,
    2,
  );
  console.log("Node workflow draft, template and inspection passed");
  const { PlaybookStore } = await load("server/features/playbooks/store.js");
  const store = new PlaybookStore(database);
  const saved = await store.edit({ op: "create", name: "Node playbook", body: "Node steps" });
  const found = await store.search({ ids: [saved.id] });
  assert.equal(found.items[0].body, "Node steps");
  await store.edit({ op: "delete", id: saved.id });
  // Real HTTP through the same adapter the plugin uses: SSE must stream incrementally in Node.
  const { getRequestListener } = await import("@hono/node-server");
  const { createServer } = await import("node:http");
  const server = createServer(getRequestListener(app.fetch));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const stream = await fetch(`http://127.0.0.1:${port}/sky-canvas/api/events`);
  assert.match(stream.headers.get("content-type") ?? "", /text\/event-stream/);
  const reader = (stream.body as ReadableStream<Uint8Array>).getReader();
  let received = "";
  const until = async (needle: string) => {
    const deadline = Date.now() + 3000;
    while (!received.includes(needle)) {
      assert.ok(Date.now() < deadline, `SSE never delivered ${needle}: ${received}`);
      const { value, done } = await reader.read();
      assert.ok(!done, `SSE ended before ${needle}`);
      received += new TextDecoder().decode(value);
    }
  };
  await until("event: ready");
  await app.request("/sky-canvas/api/canvases", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Node SSE" }),
  });
  await until("event: changed");
  assert.match(received, /"topics":\["canvases"/);
  await reader.cancel();
  // A named page: the stream is its presence and its command inbox (open_canvas).
  const page = crypto.randomUUID();
  const named = await fetch(`http://127.0.0.1:${port}/sky-canvas/api/events?clientId=${page}`);
  const namedReader = (named.body as ReadableStream<Uint8Array>).getReader();
  received = "";
  const untilNamed = async (needle: string) => {
    const deadline = Date.now() + 3000;
    while (!received.includes(needle)) {
      assert.ok(Date.now() < deadline, `SSE never delivered ${needle}: ${received}`);
      const { value, done } = await namedReader.read();
      assert.ok(!done, `SSE ended before ${needle}`);
      received += new TextDecoder().decode(value);
    }
  };
  await untilNamed("event: ready");
  commands.report(page, "s", "board");
  const opening = commands.open(commands.target("s").clientId, "next");
  await untilNamed("event: command");
  assert.match(received, /"canvasId":"next"/);
  const id = /"id":"([0-9a-f-]{36})"/.exec(received)?.[1] as string;
  assert.equal(commands.acknowledge(page, id), true);
  await opening;
  await namedReader.cancel();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  console.log("Node SSE events passed");
  console.log("Node canvas import + tidy + playbook tools passed");
  console.log("Node 24 SQLite + Hono smoke passed");
  console.log("Node asset storage + ZIP roundtrip passed");
} finally {
  database.close();
}
