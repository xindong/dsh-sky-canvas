import { expect, test } from "bun:test";
import { createBoardCore } from "pixiboardjs/core";
import { createNodeTypeRegistry } from "../../../../shared/board/node-types.ts";
import { mediaTag, nodeName } from "../../canvases/board/labels.ts";
import { Aurora } from "../../generation/aurora.ts";
import { ensureStepDrafts } from "../../generation/default-draft.ts";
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

const fakeCtx = () => ({
  invalidate: () => {},
  display: {
    createContainer() {
      const children: unknown[] = [];
      return {
        x: 0,
        y: 0,
        rotation: 0,
        zIndex: 0,
        visible: true,
        children,
        addChild: (...items: unknown[]) => children.push(...items),
        addChildAt: (item: unknown, idx: number) => children.splice(idx, 0, item),
        removeChild: (item: unknown) => {
          const i = children.indexOf(item);
          if (i >= 0) children.splice(i, 1);
        },
        destroy: () => {},
      };
    },
  },
});

test("processing nodes resolve generated image/video/audio media kind, playback, labels, and card layer", () => {
  const created: string[] = [];
  const destroyed: string[] = [];
  const renderer = processingCard(
    (kind) => ({
      create(node) {
        created.push(kind);
        return { displayObject: { kind, x: node.x, y: node.y }, state: {} as never };
      },
      update(view, node) {
        view.displayObject.x = node.x;
        view.displayObject.y = node.y;
      },
      destroy() {
        destroyed.push(kind);
      },
    }),
    theme,
    new Aurora(),
    () => ({
      create: (node) => ({ displayObject: { visible: true, x: node.x, y: node.y } }),
      update: (view, node) => {
        view.displayObject.x = node.x;
        view.displayObject.y = node.y;
      },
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

  const imgDone = {
    ...base,
    assetRefs: { primary: { assetId: "ast_img", variant: "original" as const } },
    props: {
      ...base.props,
      status: "succeeded",
      outputMeta: {
        ast_img: { kind: "image", name: "cat.png", mimeType: "image/png", width: 640, height: 320 },
      },
    },
  };
  renderer.update(view, imgDone, ctx);
  expect(effectiveMediaKind(imgDone as never)).toBe("image");
  expect(canPlayNode(imgDone as never)).toBeFalse();
  expect(mediaTag(imgDone as never)).toBe("IMG");
  expect(nodeName(imgDone as never)).toBe("cat.png");
  expect(mediaContentRect(imgDone)).toEqual({ x: 0, y: 40, width: 320, height: 160 });
  expect(view.mediaKind).toBe("image");
  expect(view.mediaView?.displayObject.x).toBe(0);
  expect(view.displayObject.x).toBe(120);
  expect(view.statusView.displayObject.visible).toBeFalse();

  const videoDone = {
    ...base,
    assetRefs: { primary: { assetId: "ast_vid", variant: "original" as const } },
    props: {
      status: "succeeded",
      duration: 65,
      outputMeta: { ast_vid: { kind: "video", name: "clip.mp4", mimeType: "video/mp4" } },
    },
  };
  renderer.update(view, videoDone, ctx);
  expect(effectiveMediaKind(videoDone as never)).toBe("video");
  expect(canPlayNode(videoDone as never)).toBeTrue();
  expect(mediaTag(videoDone as never)).toBe("1:05");
  expect(destroyed).toEqual(["image"]);

  const audioDone = {
    ...base,
    assetRefs: { primary: { assetId: "ast_aud", variant: "original" as const } },
    props: {
      status: "succeeded",
      outputMeta: { ast_aud: { kind: "audio", name: "voice.mp3", mimeType: "audio/mpeg" } },
    },
  };
  renderer.update(view, audioDone, ctx);
  expect(effectiveMediaKind(audioDone as never)).toBe("audio");
  expect(canPlayNode(audioDone as never)).toBeTrue();
  expect(mediaContentRect(audioDone)).toEqual({ x: 0, y: 0, width: 320, height: 240 });
  renderer.destroy(view);
  expect(created).toEqual(["image", "video", "audio"]);
  expect(destroyed).toEqual(["image", "video", "audio"]);
});

test("ensureStepDrafts populates default draft.target for single-node and downstream menu runs", () => {
  const core = createBoardCore({ nodeTypes: createNodeTypeRegistry() });
  core.nodes.create({
    id: "a",
    type: "processing",
    x: 0,
    y: 0,
    width: 320,
    height: 240,
    props: { status: "idle", draft: { intent: "bird" } },
  });
  core.nodes.create({
    id: "b",
    type: "processing",
    x: 400,
    y: 0,
    width: 320,
    height: 240,
    props: { status: "idle", draft: { intent: "edit bird" } },
  });
  core.connections.create({ source: "a", target: "b" });
  const providers = [{ id: "prov1", models: ["gpt-image-2.6-flare"] }];

  const targetOf = (id: string) =>
    ((core.nodes.get(id)?.props ?? {}) as { draft?: { target?: string } }).draft?.target;
  ensureStepDrafts(core as never, "a", "only", providers);
  expect(targetOf("a")).toBe("prov1/gpt-image-2.6-flare");
  expect(targetOf("b")).toBeUndefined();

  ensureStepDrafts(core as never, "a", "downstream", providers);
  expect(targetOf("b")).toBe("prov1/gpt-image-2.6-flare");
});
