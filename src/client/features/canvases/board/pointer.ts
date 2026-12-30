import type { PixiBoard } from "pixiboardjs";
import type { TextEditorController } from "pixiboardjs/browser";
import { rotatedRectBounds } from "pixiboardjs/core";
import { general } from "../../settings/store.ts";
import { attachBoardHierarchy, sameLevelSelection } from "./selectionLevel.ts";
import { zoomBy } from "./viewport.ts";

export function hitNode(board: PixiBoard, point: { x: number; y: number }) {
  return [...board.nodes.list()]
    .filter((node) => node.visible !== false)
    .sort((a, b) => {
      const aChild = a.type === "frame" ? 0 : 1;
      const bChild = b.type === "frame" ? 0 : 1;
      return bChild - aChild || b.zIndex - a.zIndex;
    })
    .find((node) => {
      const dx = point.x - node.x,
        dy = point.y - node.y;
      const x = dx * Math.cos(node.rotation) + dy * Math.sin(node.rotation);
      const y = -dx * Math.sin(node.rotation) + dy * Math.cos(node.rotation);
      return x >= 0 && y >= 0 && x <= node.width && y <= node.height;
    });
}

export function wirePointer(
  board: PixiBoard,
  host: HTMLElement,
  editor: TextEditorController,
  rename?: (id: string) => void,
) {
  const offHierarchy = attachBoardHierarchy(board);
  let space = false;
  let gesture:
    | {
        x: number;
        y: number;
        world: { x: number; y: number };
        pan: boolean;
        additive: string[];
        move?: ReturnType<PixiBoard["transform"]["beginMove"]>;
      }
    | undefined;
  const box = document.createElement("div");
  box.className =
    "sky:absolute sky:pointer-events-none sky:border sky:border-primary sky:bg-primary/5 sky:z-5";
  box.hidden = true;
  host.append(box);
  const point = (event: MouseEvent) => {
    const rect = host.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const key = (event: KeyboardEvent) => {
    if (event.code === "Space") space = event.type === "keydown";
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0 && event.button !== 1) return;
    if (event.target instanceof HTMLElement && event.target.closest("textarea,input")) return;

    const at = point(event),
      world = board.viewport.toWorld(at);
    const pan = space || event.button === 1;
    const hit = pan ? undefined : hitNode(board, world);
    const active = editor.activeNodeId();
    if (active) {
      if (hit?.id === active) {
        editor.open(active);
        return;
      }
      editor.close({ commit: true });
      if (!hit) return;
    }
    board.focus();
    host.focus();
    const additive = event.shiftKey || event.metaKey || event.ctrlKey;
    if (!pan) {
      if (hit) {
        if (additive) board.selection.toggle(hit.id);
        else if (!board.selection.get().includes(hit.id)) board.selection.set([hit.id]);
      } else if (!additive) board.selection.clear();
    }
    gesture = {
      x: at.x,
      y: at.y,
      world,
      pan,
      additive: board.selection.get(),
      move: hit ? board.transform.beginMove() : undefined,
    };
    host.setPointerCapture(event.pointerId);
    event.preventDefault();
  };
  const move = (event: PointerEvent) => {
    if (!gesture) return;
    const at = point(event),
      dx = at.x - gesture.x,
      dy = at.y - gesture.y;
    if (gesture.pan) {
      board.viewport.panBy(event.movementX, event.movementY);
      return;
    }
    if (gesture.move) {
      gesture.move.update({
        x: dx / board.viewport.get().scale,
        y: dy / board.viewport.get().scale,
      });
      return;
    }
    const x = Math.min(at.x, gesture.x),
      y = Math.min(at.y, gesture.y);
    Object.assign(box.style, {
      left: `${x}px`,
      top: `${y}px`,
      width: `${Math.abs(dx)}px`,
      height: `${Math.abs(dy)}px`,
    });
    box.hidden = false;
    const start = board.viewport.toWorld({ x, y }),
      end = board.viewport.toWorld({ x: x + Math.abs(dx), y: y + Math.abs(dy) });
    const selected = board.nodes
      .list()
      .filter((node) => {
        if (node.parentId || node.visible === false) return false;
        const bounds = rotatedRectBounds(node);
        return (
          bounds.minX <= end.x &&
          bounds.maxX >= start.x &&
          bounds.minY <= end.y &&
          bounds.maxY >= start.y
        );
      })
      .map((node) => node.id);
    board.selection.set(
      sameLevelSelection(board, [...new Set([...gesture.additive, ...selected])]),
    );
  };
  const up = () => {
    gesture?.move?.commit();
    gesture = undefined;
    box.hidden = true;
  };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) zoomBy(board, point(event), Math.exp(-event.deltaY * 0.01));
    else if (general().wheel === "mouse") {
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? host.clientHeight : 1;
      if (event.shiftKey) board.viewport.panBy(-(event.deltaX || event.deltaY) * unit, 0);
      else zoomBy(board, point(event), Math.exp(-event.deltaY * unit * 0.002));
    } else board.viewport.panBy(-event.deltaX, -event.deltaY);
  };
  const double = (event: MouseEvent) => {
    const world = board.viewport.toWorld(point(event));
    const hit = hitNode(board, world);
    if (!hit) {
      host.dispatchEvent(
        new CustomEvent("sky:quickmenu", {
          detail: { x: event.clientX, y: event.clientY, at: world },
        }),
      );
    } else if (hit.type === "text") {
      editor.open(hit.id);
    } else if (hit.type === "frame") {
      if (world.y - hit.y <= 48) rename?.(hit.id);
      else
        host.dispatchEvent(
          new CustomEvent("sky:quickmenu", {
            detail: { x: event.clientX, y: event.clientY, at: world, frameId: hit.id },
          }),
        );
    } else {
      rename?.(hit.id);
    }
  };
  const blur = () => {
    space = false;
    up();
  };
  window.addEventListener("keydown", key);
  window.addEventListener("keyup", key);
  window.addEventListener("blur", blur);
  host.addEventListener("pointerdown", down);
  host.addEventListener("pointermove", move);
  host.addEventListener("pointerup", up);
  host.addEventListener("pointercancel", up);
  host.addEventListener("wheel", wheel, { passive: false });
  host.addEventListener("dblclick", double);
  return () => {
    offHierarchy();
    blur();
    box.remove();
    window.removeEventListener("keydown", key);
    window.removeEventListener("keyup", key);
    window.removeEventListener("blur", blur);
    host.removeEventListener("pointerdown", down);
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerup", up);
    host.removeEventListener("pointercancel", up);
    host.removeEventListener("wheel", wheel);
    host.removeEventListener("dblclick", double);
  };
}
