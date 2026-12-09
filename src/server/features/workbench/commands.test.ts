import { expect, test } from "bun:test";
import { createDatabase } from "../../db/index.js";
import { createApp } from "../../index.js";
import { WorkbenchCommands } from "./commands.js";

test("open commands target the active session, require exact client ack, cancel and expire", async () => {
  let now = 100;
  const queue = new WorkbenchCommands(() => now);
  const client = crypto.randomUUID();
  queue.poll(client, "session", "board");
  queue.poll(crypto.randomUUID(), "other", "other-board");
  expect(queue.target("session")).toMatchObject({ clientId: client, canvasId: "board" });
  const opening = queue.open(client, "new");
  const [command] = queue.poll(client, "session");
  expect(command.canvasId).toBe("new");
  expect(queue.acknowledge("wrong", command.id)).toBe(false);
  expect(queue.acknowledge(client, command.id)).toBe(true);
  await opening;
  expect(queue.poll(client, "session")).toHaveLength(0);
  const controller = new AbortController();
  const aborted = queue.open(client, "new", controller.signal);
  controller.abort();
  await expect(aborted).rejects.toThrow("取消");
  now += 6001;
  expect(() => queue.target("session")).toThrow("DSH 页面");
});
test("workbench routes validate envelopes and confirm real command queue", async () => {
  const db = await createDatabase(":memory:");
  try {
    const commands = new WorkbenchCommands();
    const app = createApp({ database: db, commands });
    const post = (path: string, body: unknown) =>
      app.request("/sky-canvas/api/workbench/" + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const clientId = crypto.randomUUID();
    expect((await post("poll", { clientId: "bad" })).status).toBe(400);
    await post("poll", { clientId, sessionId: "s" });
    const pending = commands.open(clientId, "board");
    const { commands: items } = await (await post("poll", { clientId, sessionId: "s" })).json();
    await post("ack", { clientId, id: items[0].id });
    await pending;
  } finally {
    db.close();
  }
});

test("unloading rejects queued opens instead of leaving timers running", async () => {
  const queue = new WorkbenchCommands();
  const client = crypto.randomUUID();
  queue.poll(client);
  const pending = queue.open(client, "board");
  queue.dispose();
  await expect(pending).rejects.toThrow("卸载");
  expect(() => queue.target()).toThrow();
});

test("prefer visible session page; hidden page still receives commands when it is the only viewer", async () => {
  const queue = new WorkbenchCommands();
  const visible = crypto.randomUUID();
  const hidden = crypto.randomUUID();
  queue.poll(visible, "s", "board", true);
  queue.poll(hidden, "s", "other", false);
  expect(queue.target("s").clientId).toBe(visible);
  queue.poll(hidden, "hidden-session", "other", false);
  expect(queue.target("hidden-session").clientId).toBe(hidden);
});
