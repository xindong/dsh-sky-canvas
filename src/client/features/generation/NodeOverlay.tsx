// Source: Cindy sky-canvas ui/NodeOverlay.tsx (MIT).
import type { PixiBoard } from "pixiboardjs";
import { attachOverlayLayer, projectOverlayItem, resolveOverlayBounds } from "pixiboardjs/browser";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { uncoveredWidth } from "../canvases/board/viewport.ts";

type Props = { board: PixiBoard; host: HTMLElement; id: string; children: ReactNode };
const EDGE = 10;

/** Keeps the panel above its node, flipping below when there is no room. */
export function NodeOverlay({ board, host, id, children }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [content] = useState(() => document.createElement("div"));
  useLayoutEffect(() => {
    content.style.width = "max-content";
    const layer = attachOverlayLayer(board, {
      container: container.current as HTMLDivElement,
      wheelSurface: host,
      candidates: () => [id],
      item: () => ({ anchor: "top", scale: "screen", offset: { x: 0, y: -8 } }),
      render({ element, placement, node }) {
        if (content.parentNode !== element) element.appendChild(content);
        const { x, y } = placement.screen;
        const w = content.offsetWidth,
          h = content.offsetHeight;
        const right = uncoveredWidth(host) - EDGE,
          bottom = host.clientHeight - EDGE;
        let dy = -h;
        if (y - h < EDGE) {
          const below = projectOverlayItem(
            node,
            { anchor: "bottom", scale: "screen", offset: { x: 0, y: 8 } },
            board.viewport.get(),
            resolveOverlayBounds(node, board.nodeTypes),
          );
          if (below && below.screen.y + h <= bottom) dy = below.screen.y - y;
        }
        const dx = Math.max(EDGE - x, Math.min(-w / 2, right - x - w));
        dy = Math.max(EDGE - y, Math.min(dy, bottom - h - y));
        content.style.transformOrigin = dy >= 0 ? "center top" : "center bottom";
        content.style.translate = dx + "px " + dy + "px";
      },
    });
    const observer = new ResizeObserver(() => layer.flush());
    observer.observe(content);
    observer.observe(host);
    return () => {
      observer.disconnect();
      layer.destroy();
    };
  }, [board, host, id, content]);
  return (
    <div ref={container} className="sky:absolute sky:inset-0 sky:z-12 sky:pointer-events-none">
      {createPortal(children, content)}
    </div>
  );
}
