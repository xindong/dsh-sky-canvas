import { afterEach, expect, test } from "bun:test";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { createApp } from "../../index.js";
import { PlaybookSync } from "./cloud.js";
import { PlaybookStore } from "./store.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
async function setup() {
  database = await createDatabase(":memory:");
  return new PlaybookStore(database);
}
test("fallback catalog matches Cindy; CRUD partial updates, pagination, bodies and readonly protection", async () => {
  const store = await setup();
  const initial = await store.all();
  expect(initial).toHaveLength(10);
  const created = await store.edit({
    op: "create",
    name: "分镜设计",
    description: "描述",
    keywords: ["分镜"],
    body: "先列场景再编排",
  });
  const id = created.id!;
  await store.edit({ op: "update", id, name: "分镜规划" });
  expect((await store.all())[0]).toMatchObject({
    name: "分镜规划",
    body: "先列场景再编排",
    description: "描述",
  });
  const search = await store.search({ query: "分镜规划", with_body: true });
  expect("results" in search && search.results[0]).toMatchObject({ id, body: "先列场景再编排" });
  const detail = await store.search({ ids: [id, "missing"] });
  expect(detail).toMatchObject({ missing: ["missing"] });
  expect((await store.all()).find((p) => p.id === id)!.uses).toBe(2);
  const page = await store.search({ page: 2, limit: 2 });
  expect(page).toMatchObject({ page: 2, pageSize: 2, total: 11 });
  await expect(store.edit({ op: "update", id: initial[0].id, name: "修改" })).rejects.toThrow(
    "只读",
  );
  await expect(store.edit({ op: "delete", id: initial[0].id })).rejects.toThrow("只读");
  await expect(store.edit({ op: "create", name: " " })).rejects.toThrow();
  await expect(store.search({ ids: Array(6).fill(id) })).rejects.toThrow();
  await store.edit({ op: "delete", id });
  expect(await store.all()).toHaveLength(10);
});
test("cloud sync single flight, persistent TTL, ETag 304, invalid bundle and offline retain catalog", async () => {
  const store = await setup();
  let now = 1_000_000;
  let calls = 0;
  let etag: string | null = null;
  let response = () =>
    Response.json(
      { schemaVersion: 1, items: [{ id: "pb_cloud", name: "云秘籍", body: "步骤", keywords: [] }] },
      { headers: { etag: '"test"' } },
    );
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    calls++;
    etag = new Headers(init?.headers).get("if-none-match");
    return response();
  }) as typeof fetch;
  const sync = new PlaybookSync(database, fetcher, () => now);
  const [a, b] = await Promise.all([sync.sync(), sync.sync()]);
  expect(a.status).toBe("updated");
  expect(b.status).toBe("updated");
  expect(calls).toBe(1);
  expect(await store.all()).toHaveLength(1);
  const restarted = new PlaybookSync(database, fetcher, () => now);
  expect((await restarted.sync()).status).toBe("fresh");
  expect(calls).toBe(1);
  now += 86_400_001;
  response = () => new Response(null, { status: 304 });
  expect((await restarted.sync()).status).toBe("not_modified");
  expect(String(etag)).toBe('"test"');
  response = () => Response.json({ schemaVersion: 1, items: [] });
  expect((await restarted.sync(true)).status).toBe("error");
  expect(await store.all()).toHaveLength(1);
  response = () => {
    throw new Error("offline");
  };
  expect((await restarted.sync(true)).status).toBe("error");
  expect((await restarted.sync()).status).toBe("fresh");
  expect(await store.all()).toHaveLength(1);
  await expect(store.edit({ op: "delete", id: "pb_cloud" })).rejects.toThrow("只读");
});

test("panel routes list, read without counting use, edit and protect official records", async () => {
  const { createDatabase } = await import("../../db/index.js");
  const { createApp } = await import("../../index.js");
  const database = await createDatabase(":memory:");
  const app = createApp({ database });
  const base = "/sky-canvas/api/playbooks";
  const json = (body: unknown) => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const list = await (await app.request(base)).json();
  expect(list.builtinTotal).toBeGreaterThan(0);
  expect(list.catalogSource).toBe("fallback");
  const official = list.items[0].id;
  expect((await app.request(`${base}/${official}`)).status).toBe(200);
  expect((await (await app.request(`${base}/${official}`)).json()).item.uses).toBe(0);
  expect((await app.request(base, json({ op: "delete", id: official }))).status).toBe(400);
  const created = await (await app.request(base, json({ op: "create", name: "我的" }))).json();
  expect((await (await app.request(`${base}?query=我的`)).json()).mineTotal).toBe(1);
  expect((await app.request(base, json({ op: "delete", id: created.id }))).status).toBe(200);
  expect((await app.request(`${base}/${created.id}`)).status).toBe(404);
  database.close();
});

test("batch import skips same-name playbooks and reports counts", async () => {
  database = await createDatabase(":memory:");
  const app = createApp({ database });
  const send = async (names: string[]) =>
    (
      await app.request("/sky-canvas/api/playbooks/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: names.map((name) => ({ name, body: `body ${name}` })) }),
      })
    ).json();
  const first = await send(["Alpha", "alpha", "Beta"]);
  expect(first.imported).toBe(2);
  expect(first.skipped).toBe(1);
  expect(typeof first.lastId).toBe("string");
  const second = await send(["BETA", "Gamma"]);
  expect(second.imported).toBe(1);
  expect(second.skipped).toBe(1);
});
