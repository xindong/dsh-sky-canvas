import { useEffect } from "react";
import type { ReadyBoard } from "./BoardSurface.tsx";
import { hitNode } from "./board/pointer.ts";

export type Menu = {
  x: number;
  y: number;
  nodeId?: string;
  frameId?: string;
  at: { x: number; y: number };
  linkFrom?: string;
  quick?: boolean;
};

/** Open the menu on right click, or the short creation menu on a blank / frame-interior double click. */
export function useMenuTriggers(engine: ReadyBoard | undefined, setMenu: (menu: Menu) => void) {
  useEffect(() => {
    if (!engine) return;
    const host = document.querySelector<HTMLElement>("[data-sky-board]");
    if (!host) return;
    const open = (event: MouseEvent) => {
      event.preventDefault();
      const rect = host.getBoundingClientRect();
      const at = engine.board.viewport.toWorld({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      const node = hitNode(engine.board, at);
      if (node && (node.type === "frame" || !engine.board.selection.get().includes(node.id)))
        engine.board.selection.set([node.id]);
      setMenu({
        x: Math.min(event.clientX, innerWidth - 220),
        y: Math.min(event.clientY, innerHeight - (node ? 380 : 300)),
        nodeId: node?.id,
        at,
      });
    };
    const quick = (event: Event) => {
      const { x, y, at, frameId } = (event as CustomEvent).detail;
      setMenu({
        x: Math.min(x, innerWidth - 220),
        y: Math.min(y, innerHeight - 150),
        at,
        frameId,
        quick: true,
      });
    };
    host.addEventListener("contextmenu", open);
    host.addEventListener("sky:quickmenu", quick);
    return () => {
      host.removeEventListener("contextmenu", open);
      host.removeEventListener("sky:quickmenu", quick);
    };
  }, [engine, setMenu]);
}
