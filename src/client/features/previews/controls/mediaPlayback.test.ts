import { expect, test } from "bun:test";
import { createMediaPlaybackController } from "./mediaPlayback.ts";
import { pagePosition } from "./pagination.ts";

class FakeMedia extends EventTarget {
  readyState = 1;
  paused = true;
  ended = false;
  duration = 12;
  seeking = false;
  error = null;
  private time = 0;
  get currentTime() {
    return this.time;
  }
  set currentTime(value: number) {
    this.time = value;
    queueMicrotask(() => this.dispatchEvent(new Event("seeked")));
  }
  load() {
    if (this.readyState) this.dispatchEvent(new Event("loadedmetadata"));
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
  async play() {
    this.paused = false;
    this.ended = false;
    this.dispatchEvent(new Event("play"));
  }
}

test("media resumes at saved position, coalesces seeks and releases on unload", async () => {
  const element = new FakeMedia();
  let released = 0;
  const player = createMediaPlaybackController({
    createElement: async () => element as unknown as HTMLMediaElement,
    destroyElement: () => released++,
    initialTime: 3,
  });
  await player.controls.toggle();
  expect(player.controls.isPlaying()).toBe(true);
  expect(element.currentTime).toBe(3);
  await Promise.all([player.controls.seek(6), player.controls.seek(7)]);
  expect(element.currentTime).toBe(7);
  await player.controls.toggle();
  expect(player.controls.isPlaying()).toBe(false);
  player.destroy();
  expect(released).toBe(1);
});

test("closing during metadata loading settles pending playback and does not leak waits", async () => {
  const element = new FakeMedia();
  element.readyState = 0;
  let released = 0;
  const player = createMediaPlaybackController({
    createElement: async () => element as unknown as HTMLMediaElement,
    destroyElement: () => released++,
  });
  const pending = player.controls.toggle();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  player.destroy();
  await pending.catch((error) => expect(error.name).toBe("AbortError"));
  expect(released).toBe(1);
  expect(player.controls.isPlaying()).toBe(false);
});

test("page navigation clamps to document boundaries", () => {
  expect(pagePosition(0, 4)).toEqual({ page: 1, count: 4 });
  expect(pagePosition(100, 4)).toEqual({ page: 4, count: 4 });
  expect(pagePosition(undefined, undefined)).toEqual({ page: 1, count: 1 });
});
