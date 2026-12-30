// Source: sky-canvas/packages/protocol/src/frames.ts (MIT).
import type { BoardChangeSet, BoardCore } from "pixiboardjs/core";
import { FRAME_CONTAINER_PADDING as pad } from "./node-types.ts";

export type FrameBox = { x: number; y: number; width: number; height: number };

const EPS = 1e-6;
const boxChanged = (a: FrameBox, b: FrameBox) =>
  Math.abs(a.x - b.x) > EPS ||
  Math.abs(a.y - b.y) > EPS ||
  Math.abs(a.width - b.width) > EPS ||
  Math.abs(a.height - b.height) > EPS;

/** 有内容的创作流始终贴合子节点。空框保留新建时的操作区域。 */
export function frameBox(frame: FrameBox, children: readonly FrameBox[]): FrameBox {
  if (!children.length) return { x: frame.x, y: frame.y, width: 720, height: 400 };
  let left = Number.POSITIVE_INFINITY,
    top = Number.POSITIVE_INFINITY,
    right = Number.NEGATIVE_INFINITY,
    bottom = Number.NEGATIVE_INFINITY;
  for (const n of children) {
    left = Math.min(left, n.x);
    top = Math.min(top, n.y);
    right = Math.max(right, n.x + n.width);
    bottom = Math.max(bottom, n.y + n.height);
  }
  return {
    x: left - pad.left,
    y: top - pad.top,
    width: right - left + pad.left + pad.right,
    height: bottom - top + pad.top + pad.bottom,
  };
}

type FrameBoard = { nodes: Pick<BoardCore["nodes"], "get" | "list" | "childrenOf"> };

/**
 * 只重算变动节点的新旧父框：
 * - 内存中维护父子索引与子节点包围盒，避免每帧调用 childrenOf 深拷贝全部子节点 props；
 * - 使用微米级容差忽略非整数缩放拖动时的 IEEE-754 浮点尾差，避免整框平移触发二次 frame-fit 事务。
 */
export function trackFrames(board: FrameBoard, apply: (changes: Map<string, FrameBox>) => void) {
  const parents = new Map<string, string>();
  const kids = new Map<string, Set<string>>();
  const boxes = new Map<string, FrameBox>();
  const dirty = new Set<string>();
  let scheduled = false;

  function linkParent(id: string, parentId?: string) {
    const prev = parents.get(id);
    if (prev === parentId) return;
    if (prev) {
      dirty.add(prev);
      const set = kids.get(prev);
      if (set) {
        set.delete(id);
        if (!set.size) kids.delete(prev);
      }
    }
    if (parentId) {
      parents.set(id, parentId);
      let set = kids.get(parentId);
      if (!set) {
        set = new Set();
        kids.set(parentId, set);
      }
      set.add(id);
      dirty.add(parentId);
    } else {
      parents.delete(id);
    }
  }

  function flush() {
    scheduled = false;
    const changes = new Map<string, FrameBox>();
    for (const id of dirty) {
      const frame = boxes.get(id) ?? board.nodes.get(id);
      if (!frame || board.nodes.get(id)?.type !== "frame") continue;
      const childIds = kids.get(id);
      const childBoxes: FrameBox[] = [];
      if (childIds) {
        for (const cid of childIds) {
          const b = boxes.get(cid);
          if (b) childBoxes.push(b);
        }
      }
      const box = frameBox(frame, childBoxes);
      if (boxChanged(frame, box)) {
        boxes.set(id, box);
        changes.set(id, box);
      }
    }
    dirty.clear();
    if (changes.size) apply(changes);
  }

  function reset() {
    parents.clear();
    kids.clear();
    boxes.clear();
    dirty.clear();
    for (const n of board.nodes.list()) {
      boxes.set(n.id, { x: n.x, y: n.y, width: n.width, height: n.height });
      if (n.type === "frame") dirty.add(n.id);
      if (n.parentId) linkParent(n.id, n.parentId);
    }
    flush();
  }

  function changed(set: BoardChangeSet) {
    if (set.origin === "frame-fit") {
      for (const id of set.updatedNodeIds) {
        const n = board.nodes.get(id);
        if (n) boxes.set(id, { x: n.x, y: n.y, width: n.width, height: n.height });
      }
      return;
    }
    for (const id of set.removedNodeIds) {
      boxes.delete(id);
      kids.delete(id);
      linkParent(id, undefined);
    }
    for (const id of [...set.addedNodeIds, ...set.updatedNodeIds]) {
      const n = board.nodes.get(id);
      if (!n) {
        boxes.delete(id);
        linkParent(id, undefined);
        continue;
      }
      boxes.set(id, { x: n.x, y: n.y, width: n.width, height: n.height });
      linkParent(id, n.parentId);
      if (n.parentId) dirty.add(n.parentId);
      if (n.type === "frame") dirty.add(id);
    }
    if (dirty.size && !scheduled) {
      scheduled = true;
      queueMicrotask(flush);
    }
  }

  return { reset, changed };
}
