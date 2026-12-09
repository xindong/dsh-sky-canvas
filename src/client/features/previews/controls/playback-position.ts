import type { PixiBoard } from "pixiboardjs";
import { mediaNode } from "./media-utils.ts";

export function resetPlaybackTime(board: PixiBoard, nodeId: string) {
  const node = mediaNode(board, nodeId);
  if (!node || node.props.playbackTime === undefined) return;
  const { playbackTime: _drop, ...props } = node.props;
  board.transaction("Playback position", () => board.nodes.update(nodeId, { props }), {
    origin: "ui",
    recordHistory: false,
  });
}
