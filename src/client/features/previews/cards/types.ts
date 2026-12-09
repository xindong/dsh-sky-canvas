import type { AudioCard } from "./audioCard.ts";
import type { Backdrop } from "./backdrop.ts";
import type { FileCard } from "./fileCard.ts";
export type Info = {
  pageCount?: number;
  duration?: number;
  intrinsicWidth?: number;
  intrinsicHeight?: number;
};
export type TextureLease = {
  texture?: unknown;
  width?: number;
  height?: number;
  release?: () => void;
};
export type PreviewService = {
  acquireTexture(ref: { assetId: string; variant?: string }, page?: number): Promise<TextureLease>;
  knownInfo(assetId: string): Info | undefined;
  onTextureReplaced(assetId: string, listener: () => void): () => void;
};
export type InfoSink = (nodeId: string, patch: Info) => void;
export type LiveProgress = { fraction: number; playing: boolean } | undefined;
// Renderer context and display ports are supplied by the SDK at runtime.
export type Display = any;
export type MediaNode = any;
export type State = {
  file?: FileCard;
  backdrop?: Backdrop;
  card?: AudioCard;
  content: Display;
  image: Display;
  clip?: Display;
  ref?: { assetId: string; variant?: string };
  refKey?: string;
  page: number;
  naturalWidth?: number;
  naturalHeight?: number;
  live?: LiveProgress;
  tintOff?: () => void;
  progressOff?: () => void;
  unsubscribe?: () => void;
  lease?: TextureLease;
  attempts: number;
  generation: number;
  retryTimer?: ReturnType<typeof setTimeout>;
  node: MediaNode;
  destroyed?: boolean;
};
export type View = { displayObject: Display; state: State };
