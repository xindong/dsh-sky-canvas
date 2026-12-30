import { expect, test } from "bun:test";
import { createBoardCore } from "pixiboardjs/core";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { mediaTag, nodeName } from "../../canvases/board/labels.ts";
import { Aurora } from "../../generation/aurora.ts";
import { ensureStepDrafts } from "../../generation/default-draft.ts";
import { InlinePlayback } from "../controls/InlinePlayback.ts";
import { canPlayNode, effectiveMediaKind } from "../controls/media-utils.ts";
import { mediaContentRect } from "./media-state.ts";
import { processingCard } from "./processingCard.ts";
import type { CardTheme } from "./theme.ts";

const theme: CardTheme = {
  color: () => 0x223344,
  parse: () => ({ color: 0x223344, alpha: 1 }),
  dark: () => false,
  onChange: () => () => {},
  destroy: () => {},
};

const fakeContainer = (children: unknown[] = []) => ({
  ...{ x: 0, y: 0, rotation: 0, zIndex: 0, visible: true, children, destroy: () => {} },
  addChild: (...items: unknown[]) => children.push(...items),
  addChildAt: (item: unknown, idx: number) => children.splice(idx, 0, item),
  removeChild: (item: unknown) => children.splice(children.indexOf(item), 1),
});
const fakeCtx = () => ({
  invalidate: () => {},
  display: { createContainer: () => fakeContainer() },
});

test("processing nodes resolve generated image/video/audio media kind, playback, labels, and card layer", () => {
  const created: string[] = [];
  const destroyed: string[] = [];
  const renderer = processingCard(
    (kind) => ({
      create: (node) => {
        created.push(kind);
        return { displayObject: { kind, x: node.x, y: node.y }, state: {} as never };
      },
      update: (v, node) => Object.assign(v.displayObject, { x: node.x, y: node.y }),
      destroy: () => void destroyed.push(kind),
    }),
    theme,
    new Aurora(),
    () => ({
      create: (node) => ({ displayObject: { visible: true, x: node.x, y: node.y } }),
      update: (v, node) => Object.assign(v.displayObject, { x: node.x, y: node.y }),
      destroy: () => {},
    }),
  );
  const ctx = fakeCtx();
  const base = {
    id: "PRC_1",
    type: "processing",
    x: 120,
    y: 80,
    width: 320,
    height: 240,
    rotation: 0,
    zIndex: 2,
    props: { status: "idle", draft: { intent: "cat", target: "p1/gpt-image-2.6-flare" } },
  };
  const view = renderer.create(base, ctx);
  expect(effectiveMediaKind(base as never)).toBeUndefined();
  expect(view.statusView.displayObject.visible).toBeTrue();
  expect(view.mediaView).toBeUndefined();

  const done = (
    id: string,
    meta: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ) => ({
    ...base,
    assetRefs: { primary: { assetId: id, variant: "original" as const } },
    props: { ...base.props, status: "succeeded", ...extra, outputMeta: { [id]: meta } },
  });
  const imgDone = done("ast_img", {
    kind: "image",
    name: "cat.png",
    mimeType: "image/png",
    width: 640,
    height: 320,
  });
  renderer.update(view, imgDone, ctx);
  expect([effectiveMediaKind(imgDone as never), canPlayNode(imgDone as never)]).toEqual([
    "image",
    false,
  ]);
  expect([mediaTag(imgDone as never), nodeName(imgDone as never)]).toEqual(["IMG", "cat.png"]);
  expect(mediaContentRect(imgDone)).toEqual({ x: 0, y: 40, width: 320, height: 160 });
  expect([view.mediaKind, view.mediaView?.displayObject.x, view.displayObject.x]).toEqual([
    "image",
    0,
    120,
  ]);
  expect(view.statusView.displayObject.visible).toBeFalse();

  const videoDone = done(
    "ast_vid",
    { kind: "video", name: "clip.mp4", mimeType: "video/mp4" },
    { duration: 65 },
  );
  renderer.update(view, videoDone, ctx);
  expect([
    effectiveMediaKind(videoDone as never),
    canPlayNode(videoDone as never),
    mediaTag(videoDone as never),
  ]).toEqual(["video", true, "1:05"]);
  expect(destroyed).toEqual(["image"]);

  const audioDone = done("ast_aud", { kind: "audio", name: "voice.mp3", mimeType: "audio/mpeg" });
  renderer.update(view, audioDone, ctx);
  expect([effectiveMediaKind(audioDone as never), canPlayNode(audioDone as never)]).toEqual([
    "audio",
    true,
  ]);
  expect(mediaContentRect(audioDone)).toEqual({ x: 0, y: 0, width: 320, height: 240 });
  renderer.destroy(view);
  expect(created).toEqual(["image", "video", "audio"]);
  expect(destroyed).toEqual(["image", "video", "audio"]);
});

test("ensureStepDrafts populates default draft.target for single-node and downstream menu runs", () => {
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  for (const [id, x, intent] of [
    ["a", 0, "bird"],
    ["b", 400, "edit bird"],
  ] as const) {
    core.nodes.create({
      id,
      type: "processing",
      x,
      y: 0,
      width: 320,
      height: 240,
      props: { status: "idle", draft: { intent } },
    });
  }
  core.connections.create({ source: "a", target: "b" });
  const providers = [{ id: "prov1", models: ["gpt-image-2.6-flare"] }];
  const targetOf = (id: string) =>
    ((core.nodes.get(id)?.props ?? {}) as { draft?: { target?: string } }).draft?.target;
  ensureStepDrafts(core as never, "a", "only", providers);
  expect([targetOf("a"), targetOf("b")]).toEqual(["prov1/gpt-image-2.6-flare", undefined]);
  ensureStepDrafts(core as never, "a", "downstream", providers);
  expect(targetOf("b")).toBe("prov1/gpt-image-2.6-flare");
});

test("InlinePlayback stops when a selected processing node switches primary asset or enters running", async () => {
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  core.nodes.create({
    id: "p",
    type: "processing",
    x: 0,
    y: 0,
    width: 320,
    height: 240,
    assetRefs: { primary: { assetId: "aud_1", variant: "original" } },
    props: {
      status: "succeeded",
      duration: 12,
      outputMeta: {
        aud_1: { kind: "audio", mimeType: "audio/mpeg" },
        aud_2: { kind: "audio", mimeType: "audio/mpeg" },
      },
    },
  });
  const asked: string[] = [];
  const playback = new InlinePlayback(core as never, {} as HTMLElement, () => {}, {
    originalUrl: async (id) => {
      asked.push(id);
      return "";
    },
    captureVideoFrame: async () => {},
    knownInfo: () => undefined,
  });
  playback.toggle("p");
  await Promise.resolve();
  expect(playback.getState().nodeId).toBe("p");
  core.nodes.update("p", { assetRefs: { primary: { assetId: "aud_2", variant: "original" } } });
  playback.syncSelection(core.nodes.get("p"));
  playback.toggle("p");
  await Promise.resolve();
  expect(asked).toEqual(["aud_1", "aud_2"]);
  core.nodes.update("p", {
    props: { ...(core.nodes.get("p")?.props as object), status: "running" },
  });
  playback.syncSelection(core.nodes.get("p"));
  expect(playback.getState().nodeId).toBeUndefined();
});
