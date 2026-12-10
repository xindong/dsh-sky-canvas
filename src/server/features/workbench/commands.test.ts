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

test("an open event stream keeps a page online without polling; ending it takes it offline", () => {
  let now = 0;
  const queue = new WorkbenchCommands(() => now);
  const client = crypto.randomUUID();
  const detach = queue.attach(client, () => {});
  queue.report(client, "s", "board");
  now += 60_000;
  expect(queue.target("s")).toMatchObject({ clientId: client, canvasId: "board" });
  detach();
  expect(() => queue.target("s")).toThrow("DSH 页面");
});

test("commands go to the stream, are replayed to a new one, and stay in poll until acked", async () => {
  const queue = new WorkbenchCommands();
  const client = crypto.randomUUID();
  const first: string[] = [];
  const second: string[] = [];
  queue.attach(client, (command) => first.push(command.id));
  const opening = queue.open(client, "board");
  expect(first).toHaveLength(1);
  queue.replay(client, (command) => second.push(command.id));
  expect(second).toEqual(first);
  expect(first).toHaveLength(1);
  expect(queue.poll(client, "s").map((c) => c.id)).toEqual(first);
  expect(queue.acknowledge(client, first[0] as string)).toBe(true);
  await opening;
  expect(queue.acknowledge(client, first[0] as string)).toBe(false);
  expect(queue.poll(client, "s")).toHaveLength(0);
});

test("the stream route names a page, rejects bad ids, and delivers commands only to that page", async () => {
  const db = await createDatabase(":memory:");
  try {
    const commands = new WorkbenchCommands();
    const app = createApp({ database: db, commands });
    const url = (id: string) => `/sky-canvas/api/events?clientId=${id}`;
    expect((await app.request(url("nope"))).status).toBe(400);
    const mine = crypto.randomUUID();
    const other = crypto.randomUUID();
    const read = async (id: string) => {
      const response = await app.request(url(id));
      const reader = (response.body as ReadableStream<Uint8Array>).getReader();
      let text = "";
      return {
        until: async (needle: string) => {
          while (!text.includes(needle)) {
            const { value, done } = await reader.read();
            if (done) throw new Error(`ended before ${needle}`);
            text += new TextDecoder().decode(value);
          }
          return text;
        },
        text: () => text,
        stop: () => reader.cancel(),
      };
    };
    const stream = await read(mine);
    const bystander = await read(other);
    await stream.until("event: ready");
    await bystander.until("event: ready");
    await app.request("/sky-canvas/api/workbench/presence", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId: mine, sessionId: "s", canvasId: "board" }),
    });
    expect(commands.target("s").clientId).toBe(mine);
    const opening = commands.open(mine, "next");
    const text = await stream.until("event: command");
    expect(text).toContain('"canvasId":"next"');
    expect(bystander.text()).not.toContain("event: command");
    const id = /"id":"([0-9a-f-]{36})"/.exec(text)?.[1] as string;
    await app.request("/sky-canvas/api/workbench/ack", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ clientId: mine, id }),
    });
    await opening;
    await stream.stop();
    await Bun.sleep(20);
    expect(() => commands.target("s")).toThrow();
    await bystander.stop();
  } finally {
    db.close();
  }
});
