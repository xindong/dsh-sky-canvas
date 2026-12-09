import { layoutMedia } from "./media-layout.ts";
import { isPagedNode, positive } from "./media-state.ts";
import type { InfoSink, PreviewService, View } from "./types.ts";
export function loadMedia(
  view: View,
  ctx: any,
  service: PreviewService,
  infoSink: () => InfoSink | undefined,
) {
  const state = view.state,
    ref = state.ref;
  if (!ref || state.destroyed) return;
  clearTimeout(state.retryTimer);
  const generation = ++state.generation;
  const page = state.page;
  void (async () => {
    try {
      const lease = await service.acquireTexture(ref, page);
      if (state.destroyed || generation !== state.generation) {
        lease.release?.();
        return;
      }
      const previous = state.lease;
      state.lease = lease;
      if (lease.texture) {
        state.image.texture = lease.texture;
        const texture = lease.texture as { width?: number; height?: number };
        state.naturalWidth = positive(lease.width) || positive(texture.width);
        state.naturalHeight = positive(lease.height) || positive(texture.height);
        if (state.file) state.file.root.visible = false;
        const info = service.knownInfo(ref.assetId);
        if (
          info?.pageCount &&
          isPagedNode(state.node) &&
          state.node.props?.pageCount !== info.pageCount
        )
          infoSink()?.(state.node.id, { pageCount: info.pageCount });
        if (info?.duration && !(Number(state.node.props?.duration) > 0))
          infoSink()?.(state.node.id, { duration: info.duration });
      }
      previous?.release?.();
      layoutMedia(view.displayObject, state, state.node);
      ctx.invalidate?.();
    } catch {
      if (state.destroyed || generation !== state.generation) return;
      const attempt = ++state.attempts;
      if (attempt <= 5)
        state.retryTimer = setTimeout(
          () => {
            if (!state.destroyed && generation === state.generation)
              loadMedia(view, ctx, service, infoSink);
          },
          1000 * 2 ** (attempt - 1),
        );
    }
  })();
}
