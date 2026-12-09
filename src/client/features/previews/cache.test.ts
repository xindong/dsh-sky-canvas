import { expect, test } from "bun:test";
import { PreviewTextureCache } from "./cache.ts";

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

test("invalidated pending thumbnails cannot replace a newer request or clear its flight", async () => {
  const cache = new PreviewTextureCache();
  const old = deferred<ImageBitmap | undefined>();
  const next = deferred<ImageBitmap | undefined>();
  let closed = 0;
  let calls = 0;
  const first = cache.acquire("asset:1", () => old.promise);
  cache.invalidate("asset:1");
  const second = cache.acquire("asset:1", () => {
    calls++;
    return next.promise;
  });
  old.resolve({ close: () => closed++ } as unknown as ImageBitmap);
  expect((await first).texture).toBeUndefined();
  expect(closed).toBe(1);
  const third = cache.acquire("asset:1", async () => {
    calls++;
    return undefined;
  });
  next.resolve(undefined);
  await Promise.all([second, third]);
  expect(calls).toBe(1);
  cache.destroy();
});

test("board disposal closes thumbnails that arrive after teardown", async () => {
  const cache = new PreviewTextureCache();
  const pending = deferred<ImageBitmap | undefined>();
  let closed = 0;
  const lease = cache.acquire("asset:1", () => pending.promise);
  cache.destroy();
  pending.resolve({ close: () => closed++ } as unknown as ImageBitmap);
  expect((await lease).texture).toBeUndefined();
  expect(closed).toBe(1);
});
