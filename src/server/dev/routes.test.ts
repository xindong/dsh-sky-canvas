import { afterEach, expect, test } from "bun:test";
import { createDatabase } from "../db/index.js";
import { SelectionRegistry } from "../features/conversations/selection.js";
import { createDevRoutes } from "./routes.js";

let database: Awaited<ReturnType<typeof createDatabase>>;
afterEach(() => database?.close());
test("dev routes expose the real tools and the Agent's selection context", async () => {
  database = await createDatabase(":memory:");
  const selections = new SelectionRegistry();
  const app = createDevRoutes({ database, selections, exportDir: ".build/test-exports" });
  const json = (path: string, body?: unknown) =>
    app.request(`/sky-canvas/api/dev${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  const { tools } = await (await json("/tools")).json();
  expect(tools).toContain("draw_canvas");
  expect((await json("/tools/nope", {})).status).toBe(404);
  expect(await (await json("/agent-context?sessionId=s1")).json()).toEqual({ text: null });
  const listed = await (await json("/tools/inspect_canvas", { type: "canvases" })).json();
  expect(listed.result).toMatchObject({ ok: true });
});
