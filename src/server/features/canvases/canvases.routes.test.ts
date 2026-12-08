import { afterEach, describe, expect, it } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CanvasDatabase, createDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { createApp } from "../../index.js";

describe("canvas API", () => {
  let database: CanvasDatabase | undefined;
  let dataDir: string | undefined;
  afterEach(async () => {
    database?.close();
    database = undefined;
    if (dataDir !== undefined) await rm(dataDir, { recursive: true, force: true });
    dataDir = undefined;
  });

  async function setup() {
    database = await createDatabase(":memory:");
    return createApp({ database });
  }

  it("reports runtime and an empty canvas list", async () => {
    const app = await setup();
    const health = await app.request("/sky-canvas/api/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: "ok", runtime: "bun", version: "0.1.0" });
    expect(await (await app.request("/sky-canvas/api/canvases")).json()).toEqual({ items: [] });
  });

  it("creates a canvas and returns its detail", async () => {
    const app = await setup();
    const response = await app.request("/sky-canvas/api/canvases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "  Sketch  " }),
    });
    expect(response.status).toBe(201);
    const { item } = (await response.json()) as {
      item: { id: string; name: string; createdAt: string; updatedAt: string };
    };
    expect(item.name).toBe("Sketch");
    expect(item.updatedAt).toBe(item.createdAt);
    expect(await (await app.request(`/sky-canvas/api/canvases/${item.id}`)).json()).toEqual({
      item,
    });
  });

  it("rejects invalid input and reports a missing canvas", async () => {
    const app = await setup();
    const invalid = await app.request("/sky-canvas/api/canvases", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "  " }),
    });
    expect(invalid.status).toBe(400);
    expect((await app.request("/sky-canvas/api/canvases/missing")).status).toBe(404);
  });

  it("keeps free numeric names and fills the smallest numeric slot on conflict", async () => {
    const app = await setup();
    const create = (name?: string) =>
      app.request("/sky-canvas/api/canvases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(name === undefined ? {} : { name }),
      });
    const responses = await Promise.all([
      create("Board"),
      create("Board 3"),
      create("board"),
      create("Board 9"),
      create(),
      create(),
    ]);
    const names = await Promise.all(
      responses.map(
        async (response) => ((await response.json()) as { item: { name: string } }).item.name,
      ),
    );
    expect(names).toEqual(["Board", "Board 3", "board 2", "Board 9", "未命名画布", "未命名画布 2"]);
  });

  it("keeps duplicate names within the 60-character limit", async () => {
    const app = await setup();
    const create = () =>
      app.request("/sky-canvas/api/canvases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "x".repeat(60) }),
      });
    const first = ((await (await create()).json()) as { item: { name: string } }).item.name;
    const second = ((await (await create()).json()) as { item: { name: string } }).item.name;
    expect(first).toHaveLength(60);
    expect(second).toHaveLength(60);
    expect(second.endsWith(" 2")).toBe(true);
  });

  it("rolls back failed writes", async () => {
    await setup();
    const current = database;
    if (current === undefined) throw new Error("database setup failed");
    await expect(
      current.write(async (tx) => {
        await tx.insert(canvases).values({
          id: "rollback",
          name: "Rollback",
          nameKey: "rollback",
          createdAt: "now",
          updatedAt: "now",
        });
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await current.read((db) => db.select().from(canvases).all())).toEqual([]);
  });

  it("persists canvases after reopening a file database", async () => {
    dataDir = await mkdtemp(join(tmpdir(), "dsh-sky-canvas-"));
    const path = join(dataDir, "app.db");
    const first = await createDatabase(path);
    await first.write(async (tx) => {
      await tx.insert(canvases).values({
        id: "persisted",
        name: "Saved",
        nameKey: "saved",
        createdAt: "then",
        updatedAt: "then",
      });
    });
    first.close();
    database = await createDatabase(path);
    expect(await database.read((db) => db.select().from(canvases).all())).toHaveLength(1);
  });
});
