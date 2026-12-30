import type { PixiBoard } from "pixiboardjs";
import type { BoardNode, JsonValue } from "pixiboardjs/core";
import { capability } from "../../../../shared/schemas/generation.ts";

export type MediaNode = Omit<BoardNode, "props"> & { props: Record<string, JsonValue> };
export type PlaybackService = {
  originalUrl(assetId: string): Promise<string>;
  captureVideoFrame(assetId: string, video: HTMLVideoElement): Promise<void>;
  knownInfo(assetId: string): { pageCount?: number; duration?: number } | undefined;
};
export const canPlay = (type: string) => type === "audio" || type === "video";
export const isMedia = (type: string) =>
  ["image", "video", "audio", "model", "html", "markdown", "text-file", "file"].includes(type);

export function effectiveMediaKind(node?: BoardNode | MediaNode): string | undefined {
  if (!node) return undefined;
  if (isMedia(node.type)) return node.type;
  if (node.type !== "processing") return undefined;
  const primary = node.assetRefs?.primary?.assetId;
  if (!primary) return undefined;
  const props =
    node.props && typeof node.props === "object" && !Array.isArray(node.props)
      ? (node.props as Record<string, unknown>)
      : {};
  const outputMeta = props.outputMeta as
    | Record<string, { kind?: string; mimeType?: string }>
    | undefined;
  const metaKind = outputMeta?.[primary]?.kind;
  if (typeof metaKind === "string" && isMedia(metaKind)) return metaKind;
  const mime = String(outputMeta?.[primary]?.mimeType ?? props.mimeType ?? "").toLowerCase();
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("image/")) return "image";
  const target = (props.draft as { target?: unknown } | undefined)?.target;
  if (typeof target === "string") {
    const slash = target.indexOf("/");
    if (slash > 0) return capability(target.slice(slash + 1)).kind;
  }
  return undefined;
}

export const canPlayNode = (node?: BoardNode | MediaNode) =>
  canPlay(effectiveMediaKind(node) ?? "");

export function mediaNode(board: PixiBoard, id?: string): MediaNode | undefined {
  const node = id ? board.nodes.get(id) : undefined;
  if (!node) return;
  return {
    ...node,
    props:
      node.props && typeof node.props === "object" && !Array.isArray(node.props) ? node.props : {},
  };
}
export const primaryAsset = (node?: BoardNode) => node?.assetRefs?.primary?.assetId;
export function formatTime(seconds: number) {
  const time = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  return `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, "0")}`;
}

export type PlaybackState = {
  nodeId?: string;
  loading: boolean;
  playing: boolean;
  current: number;
  duration: number;
};
