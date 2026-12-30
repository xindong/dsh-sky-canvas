import { fitMediaRect, resolveTextureAssetRef } from "pixiboardjs";
import { effectiveMediaKind } from "../controls/media-utils.ts";
import { extensionOf } from "./file-info.ts";
import type { LiveProgress, MediaNode, State } from "./types.ts";
export const MEDIA_KINDS = [
  "image",
  "video",
  "audio",
  "model",
  "html",
  "markdown",
  "text-file",
  "file",
];
export const PAGED_KINDS = new Set(["markdown", "html", "text-file"]);
export const isPdfNode = (node: MediaNode) =>
  node?.type === "file" &&
  (node.props?.mimeType === "application/pdf" ||
    extensionOf(node.props?.name ?? node.name) === "pdf");
export const isPagedNode = (node: MediaNode) => PAGED_KINDS.has(node?.type) || isPdfNode(node);
export const pageOf = (node: MediaNode) =>
  isPagedNode(node) ? Math.max(1, Math.floor(Number(node.props?.page) || 1)) : 1;
export function textureRef(node: MediaNode, kind: string): State["ref"] {
  if (kind === "audio") {
    const assetId = node.assetRefs?.primary?.assetId;
    return assetId ? { assetId, variant: "preview" } : undefined;
  }
  return (resolveTextureAssetRef(node, kind) ??
    (node.assetRefs?.primary
      ? { assetId: node.assetRefs.primary.assetId, variant: "preview" }
      : undefined)) as State["ref"];
}
export const refKeyOf = (ref: State["ref"], page: number) =>
  ref ? ref.assetId + ":" + (ref.variant ?? "") + ":" + page : undefined;
export const positive = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
export const naturalSizes = new Map<string, { width: number; height: number }>();
export function mediaContentRect(node: MediaNode) {
  const width = positive(node.width),
    height = positive(node.height);
  const kind = effectiveMediaKind(node) ?? node?.type;
  const fit =
    kind === "audio"
      ? "stretch"
      : node.fit === "cover" || node.fit === "stretch"
        ? node.fit
        : "contain";
  const natural = naturalSizes.get(node.id);
  const primary = node.assetRefs?.primary?.assetId;
  const meta = primary ? node.props?.outputMeta?.[primary] : undefined;
  const nw =
    positive(meta?.width) || positive(node.props?.intrinsicWidth) || positive(natural?.width);
  const nh =
    positive(meta?.height) || positive(node.props?.intrinsicHeight) || positive(natural?.height);
  return fit !== "contain" || !nw || !nh || !width || !height
    ? { x: 0, y: 0, width, height }
    : fitMediaRect({ width, height }, { width: nw, height: nh }, "contain");
}
const progressListeners = new Map<string, Set<(live: LiveProgress) => void>>();
export function publishAudioProgress(nodeId: string, live: LiveProgress) {
  for (const listener of progressListeners.get(nodeId) ?? []) listener(live);
}
export function onAudioProgress(nodeId: string, listener: (live: LiveProgress) => void) {
  let listeners = progressListeners.get(nodeId);
  if (!listeners) {
    listeners = new Set();
    progressListeners.set(nodeId, listeners);
  }
  listeners.add(listener);
  const current = listeners;
  return () => {
    current.delete(listener);
    if (!current.size) progressListeners.delete(nodeId);
  };
}
