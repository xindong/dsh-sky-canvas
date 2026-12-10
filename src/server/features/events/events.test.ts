import { afterEach, expect, test } from "bun:test";
import { createDatabase } from "../../db/index.js";
import { canvases } from "../../db/schema.js";
import { createEventRoutes } from "./events.routes.js";

let database: Awaited<ReturnType<typeof createDatabase>>;
afterEach(() => database?.close());

test("a committed write is pushed once as a coalesced changed event; close ends the stream", async () => {
  database = await createDatabase(":memory:");
  const response = await createEventRoutes(database).request("/events");
  expect(response.headers.get("content-type")).toContain("text/event-stream");
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  const until = async (needle: string) => {
    while (!text.includes(needle)) {
      const { value, done } = await reader.read();
      if (done) throw new Error(`stream ended before ${needle}`);
      text += decoder.decode(value);
    }
  };
  await until("event: ready");
  await database.write((tx) => tx.select().from(canvases)); // read-only: must stay silent
  for (const id of ["a", "b"])
    await database.write((tx) =>
      tx.insert(canvases).values({ id, name: id, nameKey: id, createdAt: "t", updatedAt: "t" }),
    );
  await until("event: changed");
  expect(text.match(/event: changed/g)?.length).toBe(1);
  // The silent read in the middle must not have produced a third event.
  database.close();
  for (;;) if ((await reader.read()).done) break;
});
