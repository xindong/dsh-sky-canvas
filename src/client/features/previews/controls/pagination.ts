import type { PixiBoard } from "pixiboardjs";
import type { BoardNode } from "pixiboardjs/core";
import { type MediaNode, mediaNode } from "./media-utils.ts";

export function pagePosition(page: unknown, count: unknown) {
  const total = Math.max(1, Math.floor(Number(count) || 1));
  return { page: Math.min(total, Math.max(1, Math.floor(Number(page) || 1))), count: total };
}
/** Match Cindy: page navigation persists with the document, without polluting edit history. */
export function setNodePage(board: PixiBoard, id: string, page: number, count?: number) {
  const node = mediaNode(board, id);
  if (!node) return;
  const next = pagePosition(page, count ?? node.props.pageCount).page;
  if (next === (Number(node.props.page) || 1)) return;
  board.transaction(
    "Turn page",
    () => board.nodes.update(id, { props: { ...node.props, page: next } }),
    { origin: "ui", recordHistory: false },
  );
}

export function outputAssetKeys(refs?: BoardNode["assetRefs"]): string[] {
  return Object.keys(refs ?? {})
    .filter((k) => /^output:\d+$/.test(k))
    .sort((a, b) => Number(a.slice(7)) - Number(b.slice(7)));
}

export function outputCoverPosition(node?: BoardNode | MediaNode) {
  const keys = outputAssetKeys(node?.assetRefs);
  if (keys.length <= 1) return { index: 0, total: keys.length, keys };
  const primary = node?.assetRefs?.primary?.assetId;
  const found = primary ? keys.findIndex((k) => node?.assetRefs?.[k]?.assetId === primary) : -1;
  const rawCover = Number((node?.props as Record<string, unknown> | undefined)?.coverIndex ?? 0);
  const fallback = Math.min(keys.length - 1, Math.max(0, Math.floor(rawCover || 0)));
  return { index: found >= 0 ? found : fallback, total: keys.length, keys };
}

type OutputMetaEntry = {
  name?: string;
  mimeType?: string;
  size?: number;
  width?: number;
  height?: number;
};

/** Switch primary result/cover on multi-output generation nodes so downstream steps consume it. */
export function switchNodeCover(board: PixiBoard, id: string, nextIndex: number) {
  const node = mediaNode(board, id);
  if (!node) return;
  const { keys, total, index } = outputCoverPosition(node);
  if (total <= 1) return;
  const clamped = Math.min(total - 1, Math.max(0, Math.floor(nextIndex)));
  const chosen = node.assetRefs?.[keys[clamped]];
  if (!chosen) return;
  if (clamped === index && node.assetRefs?.primary?.assetId === chosen.assetId) return;
  const metaMap = node.props.outputMeta as Record<string, OutputMetaEntry> | undefined;
  const meta = metaMap?.[chosen.assetId];
  board.transaction(
    "Switch cover",
    () =>
      board.nodes.update(id, {
        assetRefs: {
          ...node.assetRefs,
          primary: chosen,
          preview: { assetId: chosen.assetId, variant: "preview" },
        },
        props: {
          ...node.props,
          coverIndex: clamped,
          ...(meta?.name ? { name: meta.name } : {}),
          ...(meta?.mimeType ? { mimeType: meta.mimeType } : {}),
          ...(typeof meta?.size === "number" ? { size: meta.size } : {}),
          ...(meta?.width && meta?.height
            ? { intrinsicWidth: meta.width, intrinsicHeight: meta.height }
            : {}),
        },
      }),
    { origin: "ui" },
  );
}
