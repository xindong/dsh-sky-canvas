import { afterEach, expect, test } from "bun:test";
import { serverEventSchema } from "../../shared/events.js";
import { type CanvasDatabase, createDatabase } from "../db/index.js";
import * as schema from "../db/schema.js";
import { canvases } from "../db/schema.js";
import { ImportTracker } from "../features/canvases/importing.js";
import { createEventRoutes, MAX_STREAMS } from "../features/events/events.routes.js";
import { WorkbenchCommands } from "../features/workbench/commands.js";
import { EventHub } from "./hub.js";
import { TABLE_TOPICS, topicsOf } from "./topics.js";

let database: CanvasDatabase;
afterEach(() => database?.close());
const row = (id: string) => ({ id, name: id, nameKey: id, createdAt: "t", updatedAt: "t" });

test("every schema table is deliberately mapped to a topic (or to none)", async () => {
  const { getTableName, is } = await import("drizzle-orm");
  const { SQLiteTable } = await import("drizzle-orm/sqlite-core");
  const tables = Object.values(schema)
    .filter((value) => is(value, SQLiteTable))
    .map((table) => getTableName(table));
  expect(tables.length).toBeGreaterThan(5);
  for (const table of tables) expect(table in TABLE_TOPICS).toBe(true);
  expect(topicsOf(["canvas_documents", "canvases", "nope"]).sort()).toEqual([
    "canvases",
    "document",
  ]);
});

test("hub: reads and rollbacks stay silent, bursts coalesce, imports pass through, close ends", async () => {
  database = await createDatabase(":memory:");
  const imports = new ImportTracker();
  const hub = new EventHub(database, imports);
  const seen: unknown[] = [];
  hub.subscribe((event) => seen.push(event));
  await database.write((tx) => tx.select().from(canvases));
  await expect(
    database.write(async (tx) => {
      await tx.insert(canvases).values(row("rolled-back"));
      throw new Error("boom");
    }),
  ).rejects.toThrow();
  for (const id of ["a", "b"]) await database.write((tx) => tx.insert(canvases).values(row(id)));
  imports.begin("a")();
  await Bun.sleep(80);
  expect(seen).toEqual([
    { type: "importing", canvasId: "a", count: 1 },
    { type: "importing", canvasId: "a", count: 0 },
    { type: "changed", topics: ["canvases"] },
  ]);
  expect(hub.ready()).toEqual({ type: "ready", importing: {} });
  database.close();
  expect(seen.at(-1)).toBeNull();
});

test("stream: ready carries import state, events parse against the schema, close ends it", async () => {
  database = await createDatabase(":memory:");
  const imports = new ImportTracker();
  imports.begin("busy");
  const hub = new EventHub(database, imports);
  const response = await createEventRoutes(hub, new WorkbenchCommands()).request("/events");
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  expect(response.headers.get("x-accel-buffering")).toBe("no");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("no body");
  const decoder = new TextDecoder();
  let text = "";
  const until = async (needle: string) => {
    while (!text.includes(needle)) {
      const { value, done } = await reader.read();
      if (done) throw new Error(`ended before ${needle}`);
      text += decoder.decode(value);
    }
  };
  await until("event: ready");
  await database.write((tx) => tx.insert(canvases).values(row("x")));
  await until("event: changed");
  const events = [...text.matchAll(/^data: (.*)$/gm)].map((m) =>
    serverEventSchema.parse(JSON.parse(m[1] ?? "")),
  );
  expect(events[0]).toEqual({ type: "ready", importing: { busy: 1 } });
  expect(events[1]).toEqual({ type: "changed", topics: ["canvases"] });
  expect(text).toContain("retry: 2000");
  expect(hub.streams).toBe(1);
  database.close();
  for (;;) if ((await reader.read()).done) break;
});

test("stream: refuses new connections beyond the cap and after close", async () => {
  database = await createDatabase(":memory:");
  const hub = new EventHub(database, new ImportTracker());
  const routes = createEventRoutes(hub, new WorkbenchCommands());
  const opened = [];
  for (let i = 0; i < MAX_STREAMS; i++) opened.push(await routes.request("/events"));
  await Bun.sleep(20);
  expect((await routes.request("/events")).status).toBe(503);
  database.close();
  expect((await routes.request("/events")).status).toBe(503);
  for (const response of opened) await response.body?.cancel();
});
