import { mediaContentRect, naturalSizes, positive } from "./media-state.ts";
import type { Display, MediaNode, State } from "./types.ts";
export function layoutMedia(display: Display, state: State, node: MediaNode) {
  display.x = node.x;
  display.y = node.y;
  display.rotation = node.rotation;
  display.zIndex = node.zIndex;
  const width = positive(node.width),
    height = positive(node.height);
  if (state.naturalWidth && state.naturalHeight)
    naturalSizes.set(node.id, { width: state.naturalWidth, height: state.naturalHeight });
  state.backdrop?.layout(width, height);
  state.file?.layout({ width, height, node });
  const fit =
    display.mediaKind === "audio"
      ? "stretch"
      : node.fit === "cover" || node.fit === "stretch"
        ? node.fit
        : "contain";
  const rect = mediaContentRect(node);
  state.image.visible = !!state.lease?.texture && width > 0 && height > 0;
  Object.assign(state.image, rect);
  if (state.card) {
    const duration = Number(node.props?.duration) || 0;
    const position = state.live
      ? state.live.fraction * duration
      : Number(node.props?.playbackTime) || 0;
    state.card.layout({
      width,
      height,
      texture: state.lease?.texture as never,
      duration,
      position,
      playing: !!state.live?.playing,
      live: !!state.live || position > 0,
    });
  }
  if (state.clip) {
    state.clip.width = width;
    state.clip.height = height;
    state.clip.visible = fit === "cover";
    state.content.mask = fit === "cover" ? state.clip : undefined;
  }
}
