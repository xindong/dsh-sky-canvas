import { Aurora } from "../../generation/aurora.ts";
// Adapted from Cindy sky-canvas board/mediaRenderer.ts (MIT).
import { AudioCard } from "./audioCard.ts";
import { Backdrop } from "./backdrop.ts";
import { FileCard } from "./fileCard.ts";
import { flowCard } from "./flowCard.ts";
import { drawFoldedNoteBg } from "./folded-note.ts";
import { layoutMedia } from "./media-layout.ts";
import { loadMedia } from "./media-load.ts";
import {
  MEDIA_KINDS,
  naturalSizes,
  onAudioProgress,
  pageOf,
  refKeyOf,
  textureRef,
} from "./media-state.ts";
import { processingCard } from "./processingCard.ts";
import { type CardTheme, createCardTheme } from "./theme.ts";
import type { InfoSink, PreviewService, State, View } from "./types.ts";

export { isPagedNode, isPdfNode, mediaContentRect, publishAudioProgress } from "./media-state.ts";

type Registry = {
  get?(type: string): any;
  register(type: string, renderer: any, options?: { replace?: boolean }): unknown;
};
function createRenderer(
  kind: string,
  service: PreviewService,
  theme: CardTheme,
  info: () => InfoSink | undefined,
) {
  const subscribe = (view: View, ctx: any) => {
    view.state.unsubscribe?.();
    const assetId = view.state.ref?.assetId;
    view.state.unsubscribe = assetId
      ? service.onTextureReplaced(assetId, () => loadMedia(view, ctx, service, info))
      : undefined;
  };
  return {
    create(node: any, ctx: any): View {
      const display = ctx.display.createContainer();
      const backdrop = kind === "audio" ? undefined : new Backdrop(theme, () => ctx.invalidate?.());
      if (backdrop) display.addChild?.(backdrop.root);
      const file = kind === "audio" ? undefined : new FileCard(theme, () => ctx.invalidate?.());
      if (file) display.addChild?.(file.root);
      const content = ctx.display.createContainer();
      const ref = textureRef(node, kind),
        page = pageOf(node);
      const image = ctx.display.createImage?.(ref, node) ?? ctx.display.createContainer();
      content.addChild?.(image);
      const clip = ctx.display.createRect?.(1, 1, 0xffffff);
      if (clip) content.addChild?.(clip);
      display.addChild?.(content);
      display.mediaKind = kind;
      const state: State = {
        file,
        backdrop,
        content,
        image,
        clip,
        ref,
        node,
        page,
        refKey: refKeyOf(ref, page),
        attempts: 0,
        generation: 0,
      };
      const view = { displayObject: display, state };
      if (kind === "audio") {
        state.card = new AudioCard(theme);
        display.addChild?.(state.card.root);
        content.visible = false;
        const redraw = () => {
          if (!state.destroyed) {
            layoutMedia(display, state, state.node);
            ctx.invalidate?.();
          }
        };
        state.tintOff = theme.onChange(redraw);
        state.progressOff = onAudioProgress(node.id, (live) => {
          state.live = live;
          redraw();
        });
      }
      layoutMedia(display, state, node);
      subscribe(view, ctx);
      loadMedia(view, ctx, service, info);
      return view;
    },
    update(view: View, node: any, ctx: any) {
      const ref = textureRef(node, kind),
        page = pageOf(node),
        key = refKeyOf(ref, page);
      const state = view.state;
      state.node = node;
      if (key !== state.refKey) {
        const sameAsset = state.ref?.assetId === ref?.assetId;
        clearTimeout(state.retryTimer);
        state.ref = ref;
        state.refKey = key;
        state.page = page;
        state.attempts = 0;
        state.generation++;
        if (!sameAsset) {
          state.lease?.release?.();
          state.lease = undefined;
          if (state.file) state.file.root.visible = true;
        }
        subscribe(view, ctx);
        loadMedia(view, ctx, service, info);
      }
      layoutMedia(view.displayObject, state, node);
    },
    destroy(view: View) {
      const state = view.state;
      state.destroyed = true;
      state.generation++;
      state.unsubscribe?.();
      state.tintOff?.();
      state.progressOff?.();
      clearTimeout(state.retryTimer);
      state.file?.destroy();
      state.backdrop?.destroy();
      state.card?.destroy();
      naturalSizes.delete(state.node.id);
      try {
        view.displayObject.destroy?.({ children: true });
      } finally {
        state.lease?.release?.();
      }
    },
  };
}
export function registerMediaRenderers(
  registry: Registry,
  service: PreviewService,
  options: { host?: HTMLElement; onInfo?: InfoSink; aurora?: Aurora } = {},
) {
  const host = options.host ?? document.documentElement;
  const theme = createCardTheme(host);
  for (const type of ["frame", "llm"]) registry.register(type, flowCard(theme), { replace: true });
  let sink = options.onInfo;
  const renderers = new Map(
    MEDIA_KINDS.map((kind) => [kind, createRenderer(kind, service, theme, () => sink)]),
  );
  for (const [kind, renderer] of renderers) registry.register(kind, renderer, { replace: true });
  registry.register(
    "processing",
    processingCard((kind) => renderers.get(kind), theme, options.aurora ?? new Aurora()),
    { replace: true },
  );
  const text = registry.get?.("text");
  if (text)
    registry.register(
      "text",
      {
        create(node: any, ctx: any) {
          const view = text.create(node, ctx);
          drawFoldedNoteBg(view, node, theme, host);
          return view;
        },
        update(view: any, node: any, ctx: any) {
          text.update(view, node, ctx);
          drawFoldedNoteBg(view, node, theme, host);
        },
        destroy(view: any) {
          text.destroy?.(view);
        },
      },
      { replace: true },
    );
  // Unknown files have exactly the same fallback card; they do not attempt decoding.
  const fallback = createRenderer("file", service, theme, () => sink);
  registry.register(
    "unknown-node",
    {
      ...fallback,
      create(node: any, ctx: any) {
        return fallback.create({ ...node, assetRefs: {} }, ctx);
      },
      update(view: View, node: any, ctx: any) {
        fallback.update(view, { ...node, assetRefs: {} }, ctx);
      },
    },
    { replace: true },
  );
  return {
    setNodeInfoSink: (next: InfoSink | undefined) => {
      sink = next;
    },
    destroy: () => {
      sink = undefined;
      theme.destroy();
    },
  };
}
