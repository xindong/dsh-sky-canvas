import { expect, test } from "bun:test";
import type { ClientEvent } from "../../lib/events.ts";
import { watchImportLock } from "./importLock.ts";

function setup() {
  let listener: (event: ClientEvent) => void = () => {};
  const log: string[] = [];
  const dispose = watchImportLock({
    canvasId: "c1",
    events: {
      subscribe: (l) => {
        listener = l;
        return () => log.push("unsubscribed");
      },
    },
    hold: (count) => {
      log.push(`hold:${count}`);
      return () => log.push("release");
    },
    onUnlocked: () => log.push("unlocked"),
  });
  return { send: (e: ClientEvent) => listener(e), log, dispose };
}

test("ready seeds the lock from the server's import counts; zero releases and reconciles once", () => {
  const { send, log } = setup();
  send({ type: "ready", importing: { other: 3, c1: 1 } });
  send({ type: "importing", canvasId: "c1", count: 2 });
  send({ type: "importing", canvasId: "other", count: 0 }); // another canvas: ignored
  send({ type: "importing", canvasId: "c1", count: 0 });
  send({ type: "importing", canvasId: "c1", count: 0 }); // already unlocked: no second reconcile
  expect(log).toEqual(["hold:1", "hold:2", "release", "unlocked"]);
});

test("a stream that goes down fails open instead of trapping the user", () => {
  const { send, log } = setup();
  send({ type: "importing", canvasId: "c1", count: 1 });
  send({ type: "status", status: "down" });
  expect(log).toEqual(["hold:1", "release", "unlocked"]);
});

test("disposing while locked releases without reconciling a dead board", () => {
  const { send, log, dispose } = setup();
  send({ type: "importing", canvasId: "c1", count: 1 });
  dispose();
  expect(log).toEqual(["hold:1", "unsubscribed", "release"]);
});
