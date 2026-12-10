import { expect, test } from "bun:test";
import { type ClientEvent, EventsClient, PAGE_ID, type SourceLike, TIMING } from "./events.ts";

class FakeSource implements SourceLike {
  closed = false;
  private readonly handlers = new Map<string, Array<(e: { data?: string }) => void>>();
  addEventListener(type: string, listener: (e: { data?: string }) => void) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), listener]);
  }
  close() {
    this.closed = true;
  }
  send(type: string, payload: unknown) {
    for (const h of this.handlers.get(type) ?? []) h({ data: JSON.stringify(payload) });
  }
  raw(type: string, data: string) {
    for (const h of this.handlers.get(type) ?? []) h({ data });
  }
}

function harness() {
  const sources: FakeSource[] = [];
  const urls: string[] = [];
  let now = 0;
  let timers: Array<{ at: number; run: () => void; id: number }> = [];
  let next = 0;
  const client = new EventsClient({
    open: (url) => {
      urls.push(url);
      const source = new FakeSource();
      sources.push(source);
      return source;
    },
    setTimeout: (run, ms) => {
      timers.push({ at: now + ms, run, id: ++next });
      return next;
    },
    clearTimeout: (id) => {
      timers = timers.filter((t) => t.id !== id);
    },
  });
  const advance = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers = timers.filter((t) => t !== due);
      now = due.at;
      due.run();
    }
    now = until;
  };
  const seen: ClientEvent[] = [];
  return {
    client,
    sources,
    urls,
    advance,
    seen,
    listen: () => client.subscribe((e) => seen.push(e)),
  };
}

test("ready makes it live; pings are swallowed; garbage and unknown shapes are ignored", () => {
  const { client, sources, seen, listen } = harness();
  listen();
  const source = sources[0] as FakeSource;
  expect(client.status).toBe("connecting");
  source.send("ready", { type: "ready", importing: { c: 1 } });
  source.send("ping", { type: "ping" });
  source.raw("changed", "not json");
  source.send("changed", { type: "changed", topics: ["nope"] });
  source.send("changed", { type: "changed", topics: ["document"] });
  expect(client.status).toBe("live");
  expect(seen).toEqual([
    { type: "status", status: "connecting" },
    { type: "status", status: "live" },
    { type: "ready", importing: { c: 1 } },
    { type: "changed", topics: ["document"] },
  ]);
});

test("no ready in time (buffered stream) or silence after live => down, then backoff reconnect", () => {
  const { client, sources, advance, listen } = harness();
  listen();
  advance(TIMING.connect + 1);
  expect(client.status).toBe("down");
  expect(sources[0]?.closed).toBe(true);
  advance(TIMING.retryMin);
  expect(sources.length).toBe(2);
  sources[1]?.send("ready", { type: "ready", importing: {} });
  expect(client.status).toBe("live");
  advance(TIMING.silence - 1);
  sources[1]?.send("ping", { type: "ping" });
  advance(TIMING.silence - 1);
  expect(client.status).toBe("live");
  advance(2);
  expect(client.status).toBe("down");
  advance(TIMING.retryMin);
  expect(sources.length).toBe(3);
});

test("a stream error reconnects with growing backoff; the last unsubscribe closes everything", () => {
  const { client, sources, advance, listen } = harness();
  const off = listen();
  sources[0]?.send("ready", { type: "ready", importing: {} });
  sources[0]?.send("error", {});
  expect(client.status).toBe("down");
  advance(TIMING.retryMin);
  expect(sources.length).toBe(2);
  sources[1]?.send("error", {});
  advance(TIMING.retryMin);
  expect(sources.length).toBe(2);
  advance(TIMING.retryMin);
  expect(sources.length).toBe(3);
  off();
  expect(sources[2]?.closed).toBe(true);
  advance(TIMING.retryMax * 2);
  expect(sources.length).toBe(3);
});

test("listeners share one connection", () => {
  const { sources, listen } = harness();
  const a = listen();
  const b = listen();
  expect(sources.length).toBe(1);
  a();
  expect(sources[0]?.closed).toBe(false);
  b();
  expect(sources[0]?.closed).toBe(true);
});

test("the stream names this page, and addressed commands reach listeners", () => {
  const { urls, sources, seen, listen } = harness();
  listen();
  expect(urls[0]).toBe(`/sky-canvas/api/events?clientId=${PAGE_ID}`);
  const command = { type: "command", id: crypto.randomUUID(), canvasId: "b" };
  sources[0]?.send("ready", { type: "ready", importing: {} });
  sources[0]?.send("command", command);
  expect(seen.at(-1)).toEqual(command as ClientEvent);
});
