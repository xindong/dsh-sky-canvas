import { expect, test } from "bun:test";
import { createCommandRunner } from "./commandRunner.ts";

const make = (ready: () => string | undefined) => {
  const acks: Array<[string, string | undefined]> = [];
  const shown: string[] = [];
  const run = createCommandRunner({
    show: (id) => shown.push(id),
    ready,
    ack: async (id, error) => void acks.push([id, error]),
    signal: new AbortController().signal,
    notReady: "not ready",
    timeout: 120,
  });
  return { run, acks, shown };
};

test("a command delivered twice (stream and poll) runs and acks once", async () => {
  let current: string | undefined;
  const { run, acks, shown } = make(() => current);
  const command = { id: "c1", canvasId: "b" };
  const first = run(command);
  const second = run(command);
  current = "b";
  await Promise.all([first, second]);
  expect(shown).toEqual(["b"]);
  expect(acks).toEqual([["c1", undefined]]);
});

test("a board that never mounts is acknowledged with an error, not left hanging", async () => {
  const { run, acks } = make(() => undefined);
  await run({ id: "c2", canvasId: "b" });
  expect(acks[0]?.[1]).toContain("not ready");
});
