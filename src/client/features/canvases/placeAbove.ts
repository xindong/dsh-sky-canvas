import type { PixiBoard } from "pixiboardjs";
import type { BoardNode } from "pixiboardjs/core";
import { uncoveredWidth } from "./board/viewport.ts";

/** 把悬浮操作栏放在节点下方（放不下放上方），水平居中并收进画布。 */
export function placeAbove(
  el: HTMLElement | null,
  board: PixiBoard,
  node: BoardNode | undefined,
  host: HTMLElement,
) {
  if (!el || !node) return;
  const { width, height } = el.getBoundingClientRect();
  const bounds = host.getBoundingClientRect();
  const parent = el.offsetParent?.getBoundingClientRect();
  const dock = host
    .closest("section[data-sky-workbench]")
    ?.querySelector("[data-composer-seat]")
    ?.getBoundingClientRect();
  const angle = node.rotation ?? 0;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [
    [0, 0],
    [node.width, 0],
    [node.width, node.height],
    [0, node.height],
  ].map(([x, y]) =>
    board.viewport.toScreen({
      x: node.x + x * cos - y * sin,
      y: node.y + x * sin + y * cos,
    }),
  );
  const center =
    (Math.min(...corners.map((point) => point.x)) + Math.max(...corners.map((point) => point.x))) /
    2;
  const left = Math.max(width / 2 + 12, Math.min(uncoveredWidth(host) - width / 2 - 12, center));
  const bottom = dock?.height
    ? Math.min(host.clientHeight - 12, dock.top - bounds.top - 10)
    : host.clientHeight - 12;
  const below = Math.max(...corners.map((point) => point.y)) + 6;
  const above = Math.min(...corners.map((point) => point.y)) - height - 8;
  const top = below + height <= bottom ? below : Math.max(12, Math.min(above, bottom - height));
  el.style.left = `${left + bounds.left - (parent?.left ?? 0)}px`;
  el.style.top = `${top + bounds.top - (parent?.top ?? 0)}px`;
}
