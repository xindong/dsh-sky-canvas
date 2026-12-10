import type { PixiBoard } from "pixiboardjs";
import type { BoardNode } from "pixiboardjs/core";

/** 把悬浮操作栏放在节点下方（放不下放上方），水平居中并收进画布。 */
export function placeAbove(
  el: HTMLElement | null,
  board: PixiBoard,
  node: BoardNode | undefined,
  host: HTMLElement,
) {
  if (!el || !node) return;
  const start = board.viewport.toScreen({ x: node.x, y: node.y });
  const scale = board.viewport.get().scale,
    size = el.getBoundingClientRect();
  const bounds = host.getBoundingClientRect(),
    parent = el.offsetParent?.getBoundingClientRect();
  const left = Math.max(
    size.width / 2 + 12,
    Math.min(host.clientWidth - size.width / 2 - 12, start.x + (node.width * scale) / 2),
  );
  const below = start.y + node.height * scale + 6,
    above = start.y - size.height - 8;
  const top = below + size.height <= host.clientHeight - 12 ? below : Math.max(12, above);
  el.style.left = `${left + bounds.left - (parent?.left ?? 0)}px`;
  el.style.top = `${top + bounds.top - (parent?.top ?? 0)}px`;
}
