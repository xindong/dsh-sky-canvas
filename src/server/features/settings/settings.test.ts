import { afterEach, expect, test } from "bun:test";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { createApp } from "../../index.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
const put = (app: ReturnType<typeof createApp>, body: unknown) =>
  app.request("/sky-canvas/api/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
test("general settings default, merge by field, drop defaults and reject unknown values", async () => {
  database = await createDatabase(":memory:");
  const app = createApp({ database });
  expect(await (await app.request("/sky-canvas/api/settings")).json()).toEqual({
    general: {},
    send: {},
  });
  expect(await (await put(app, { general: { grid: "lines" } })).json()).toEqual({
    general: { grid: "lines" },
    send: {},
  });
  expect(await (await put(app, { general: { wheel: "mouse", snap: "grid" } })).json()).toEqual({
    general: { grid: "lines", wheel: "mouse", snap: "grid" },
    send: {},
  });
  expect(await (await put(app, { general: { grid: "dots" } })).json()).toEqual({
    general: { wheel: "mouse", snap: "grid" },
    send: {},
  });
  expect((await put(app, { general: { grid: "bad" } })).status).toBe(400);
  expect((await put(app, { general: { extra: 1 } })).status).toBe(400);
});

test("send preferences keep an explicit empty value and restore the default on null", async () => {
  database = await createDatabase(":memory:");
  const app = createApp({ database });
  const body = async (response: Response | Promise<Response>) => (await response).json();
  expect((await body(put(app, { send: { preferences: "回复用中文" } }))).send).toEqual({
    preferences: "回复用中文",
  });
  expect((await body(put(app, { send: { preferences: "" } }))).send).toEqual({ preferences: "" });
  expect((await body(app.request("/sky-canvas/api/settings"))).send).toEqual({ preferences: "" });
  expect((await body(put(app, { send: { preferences: null } }))).send).toEqual({});
  expect((await put(app, { send: { preferences: "x".repeat(4001) } })).status).toBe(400);
});
