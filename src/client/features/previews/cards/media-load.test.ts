import { expect, test } from "bun:test";
import { loadMedia } from "./media-load.ts";
import type { PreviewService, TextureLease, View } from "./types.ts";

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function setup() {
  const pending: ((lease: TextureLease) => void)[] = [];
  const service: PreviewService = {
    acquireTexture: () => new Promise((resolve) => pending.push(resolve)),
    knownInfo: () => ({ pageCount: 3 }),
    onTextureReplaced: () => () => {},
  };
  const view: View = {
    displayObject: {},
    state: {
      content: {},
      image: {},
      ref: { assetId: "a", variant: "preview" },
      page: 1,
      node: { id: "n", type: "markdown", x: 0, y: 0, width: 100, height: 140, props: {} },
      attempts: 0,
      generation: 0,
    },
  };
  return { service, view, pending };
}
test("stale page results release their lease and never overwrite the newest page", async () => {
  const { view, service, pending } = setup();
  const old = { texture: { id: "old" }, release: () => {} };
  view.state.lease = old;
  const infos: unknown[] = [];
  const context = { invalidate: () => {} };
  loadMedia(view, context, service, () => (_id, patch) => infos.push(patch));
  view.state.page = 2;
  loadMedia(view, context, service, () => (_id, patch) => infos.push(patch));
  let staleReleased = false;
  pending[1]({ texture: { id: "newest" }, width: 100, height: 140 });
  await flush();
  pending[0]({
    texture: { id: "stale" },
    release: () => {
      staleReleased = true;
    },
  });
  await flush();
  expect(staleReleased).toBe(true);
  expect(view.state.image.texture).toEqual({ id: "newest" });
  expect(infos).toEqual([{ pageCount: 3 }]);
});
test("destroyed media views release late results and do not repaint", async () => {
  const { view, service, pending } = setup();
  let released = false,
    invalidated = false;
  loadMedia(
    view,
    {
      invalidate: () => {
        invalidated = true;
      },
    },
    service,
    () => undefined,
  );
  view.state.destroyed = true;
  pending[0]({
    texture: {},
    release: () => {
      released = true;
    },
  });
  await flush();
  expect(released).toBe(true);
  expect(invalidated).toBe(false);
});
