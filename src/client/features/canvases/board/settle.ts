import type { PixiBoard } from "pixiboardjs";
import { preferredMediaNodeSize } from "pixiboardjs";
import type { PreviewService } from "../../previews/cards/types.ts";

const SETTLE_TIMEOUT = 20_000;
type Service = Pick<PreviewService, "acquireTexture" | "knownInfo">;
/** Node types backed by an asset whose preview can tell us its real size. */
const MEDIA = new Set([
  "image",
  "video",
  "audio",
  "model",
  "html",
  "markdown",
  "text-file",
  "file",
]);
const timeout = <T>(work: Promise<T>, ms: number) =>
  Promise.race([
    work,
    new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms)),
  ]);

export const isMediaNode = (board: PixiBoard, id: string) => {
  const node = board.nodes.get(id);
  return (
    !!node &&
    MEDIA.has(node.type) &&
    !!(node.assetRefs as { primary?: unknown } | undefined)?.primary
  );
};

/**
 * Warm the new nodes' previews and correct their placeholder shape from the real content
 * (Cindy's `settleNodes`): record intrinsic size and duration, and when the proportions are off
 * keep the width and fix the height (a flipped orientation, like a landscape PDF placed as
 * portrait, takes the default size for the new shape). Outside undo history. `onEach` fires as
 * each node finishes, so a card can show real progress.
 */
export async function settleNodes(
  board: PixiBoard,
  service: Service,
  ids: string[],
  onEach?: () => void,
) {
  await Promise.all(
    ids.map(async (id) => {
      try {
        const node = board.nodes.get(id);
        const ref = (node?.assetRefs as { primary?: { assetId: string } } | undefined)?.primary;
        if (!node || !MEDIA.has(node.type) || !ref) return;
        const lease = await timeout(
          service.acquireTexture(ref, 1).catch(() => undefined),
          SETTLE_TIMEOUT,
        );
        lease?.release?.();
        const info = lease ? service.knownInfo(ref.assetId) : undefined;
        const latest = board.nodes.get(id);
        if (!latest || !info) return;
        const iw = info.intrinsicWidth;
        const ih = info.intrinsicHeight;
        const props: Record<string, unknown> = { ...(latest.props as object) };
        const sized = latest.type !== "audio" && !!iw && !!ih; // audio has a fixed card shape
        let changed = false;
        if (sized && (props.intrinsicWidth !== iw || props.intrinsicHeight !== ih)) {
          props.intrinsicWidth = iw;
          props.intrinsicHeight = ih;
          changed = true;
        }
        if (info.duration && props.duration !== info.duration) {
          props.duration = info.duration;
          changed = true;
        }
        const patch: Record<string, unknown> = {};
        if (sized && iw && ih && Math.abs(latest.width / latest.height - iw / ih) > 0.01) {
          if (latest.width >= latest.height !== iw >= ih)
            Object.assign(patch, preferredMediaNodeSize({ width: iw, height: ih }));
          else patch.height = Math.round((latest.width * ih) / iw);
        }
        if (changed) patch.props = props;
        if (Object.keys(patch).length)
          board.transaction("Settle imported media", () => board.nodes.update(id, patch as never), {
            origin: "ui",
            recordHistory: false,
          } as never);
      } finally {
        onEach?.();
      }
    }),
  );
}

/** Nodes made before intrinsic sizes were recorded: fixed quietly when a canvas opens. */
export function repairLegacyNodes(board: PixiBoard, service: Service) {
  const ids = board.nodes
    .list()
    .filter(
      (node) =>
        node.type !== "audio" &&
        isMediaNode(board, node.id) &&
        !(Number((node.props as Record<string, unknown> | undefined)?.intrinsicWidth) > 0),
    )
    .map((node) => node.id);
  if (ids.length) void settleNodes(board, service, ids);
}
