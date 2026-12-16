import type { PixiBoard } from "pixiboardjs";
import { mergeBounds, rotatedRectBounds } from "pixiboardjs/core";
import type { ViewRequest } from "../../../../shared/schemas/agent.schema.ts";
import { fitUncovered, MAX_SCALE, MIN_SCALE, uncoveredWidth } from "./viewport.ts";

function move(board: PixiBoard, host: HTMLElement, request: ViewRequest) {
  const ids = (request.nodeIds ?? board.nodes.list().map((n) => n.id)).filter((id) =>
    board.nodes.get(id),
  );
  const zoomed = request.scale !== undefined || request.zoom !== undefined;
  const placed = !!(request.center || request.pan);
  if ((request.fit || request.nodeIds) && !zoomed && !placed) {
    void fitUncovered(board, ids, host, {})?.catch(() => {});
    return;
  }
  const view = board.viewport.get();
  const width = uncoveredWidth(host),
    height = host.clientHeight;
  const bounds = request.nodeIds
    ? mergeBounds(ids.flatMap((id) => board.nodes.get(id) ?? []).map(rotatedRectBounds))
    : undefined;
  const center =
    request.center ??
    (bounds
      ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }
      : board.viewport.toWorld({ x: width / 2, y: height / 2 }));
  const scale = Math.min(
    MAX_SCALE,
    Math.max(MIN_SCALE, request.scale ?? view.scale * (request.zoom ?? 1)),
  );
  void board.viewport
    .animateTo(
      {
        scale,
        offset: {
          x: width / 2 - center.x * scale - (request.pan?.x ?? 0),
          y: height / 2 - center.y * scale - (request.pan?.y ?? 0),
        },
      },
      { duration: 460, easing: (t) => 1 - (1 - t) ** 3 },
    )
    .finished.catch(() => {});
}

/** Apply view requests left by the canvas tool, once each. */
export function attachViewRequests(board: PixiBoard, host: HTMLElement) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = "";
  const consume = () => {
    const request = board.document.toJSON().metadata?.viewRequest as ViewRequest | undefined;
    if (!request || request.id === done) return;
    done = request.id;
    board.transaction(
      "Apply view request",
      () => board.document.patchMetadata({ viewRequest: undefined } as never),
      { origin: "ui", recordHistory: false } as never,
    );
    move(board, host, request);
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(consume, 0);
  };
  const off = board.on("change", schedule);
  schedule();
  return () => {
    off();
    clearTimeout(timer);
  };
}
