import { expect, test } from "bun:test";
import { createDisposalScope } from "./disposal.ts";

test("partial initialization releases in reverse order, continues after errors and is idempotent", async () => {
  const scope = createDisposalScope();
  const calls: string[] = [];
  scope.defer(() => {
    calls.push("service");
  });
  scope.defer(async () => {
    calls.push("renderer");
    throw new Error("renderer teardown failed");
  });
  scope.defer(() => {
    calls.push("overlay");
  });
  const first = scope.destroy();
  expect(scope.destroy()).toBe(first);
  await expect(first).rejects.toBeInstanceOf(AggregateError);
  expect(calls).toEqual(["overlay", "renderer", "service"]);
  await scope.destroy().catch(() => undefined);
  expect(calls.length).toBe(3);
});
