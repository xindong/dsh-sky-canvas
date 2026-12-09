import type { PixiBoard } from "pixiboardjs";
import type { BoardNode, JsonValue } from "pixiboardjs/core";

export type MediaNode = Omit<BoardNode, "props"> & { props: Record<string, JsonValue> };
export type PlaybackService = {
  originalUrl(assetId: string): Promise<string>;
  captureVideoFrame(assetId: string, video: HTMLVideoElement): Promise<void>;
  knownInfo(assetId: string): { pageCount?: number; duration?: number } | undefined;
};
export const canPlay = (type: string) => type === "audio" || type === "video";
export const isMedia = (type: string) =>
  ["image", "video", "audio", "model", "html", "markdown", "text-file", "file"].includes(type);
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
