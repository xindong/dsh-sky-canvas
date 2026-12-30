// Source: Cindy sky-canvas board/util.ts (ADR 0028, MIT).
import type { PixiBoard } from "pixiboardjs";
import { trackFrames } from "../../../../shared/board/frames.ts";

/**
 * 选区同层（ADR 0028）：选中的节点必须属于同一层（画布根层，或同一个创作流内部）。
 * 跨层时把每个节点换成它在画布根层的祖先（即所在的创作流），去重后保持原顺序。
 */
export function sameLevelSelection(board: PixiBoard, ids: readonly string[]): string[] {
  const parentOf = (id: string) => board.nodes.get(id)?.parentId ?? "";
  if (ids.length < 2 || ids.every((id) => parentOf(id) === parentOf(ids[0]))) return [...ids];
  const root = (id: string) => {
    let cur = id;
    for (let i = 0; i < 32 && parentOf(cur); i++) cur = parentOf(cur);
    return cur;
  };
  return [...new Set(ids.map(root))];
}

/** 当前层的全部节点：选区在某个创作流内部时返回该框直接子节点，否则返回根层节点与创作流外框。 */
export function sameLevelNodes(board: PixiBoard): string[] {
  const sel = board.selection.get();
  const parent = sel.length ? board.nodes.get(sel[0])?.parentId : undefined;
  return board.nodes
    .list()
    .filter((n) => n.visible !== false && (n.parentId ?? undefined) === (parent ?? undefined))
    .map((n) => n.id);
}

/** Esc 退层：若当前选区在同一创作流内部，先退回选中外框；否则清空选区。 */
export function escapeSelectionLevel(board: PixiBoard) {
  const sel = board.selection.get();
  const parent = sel.length ? board.nodes.get(sel[0])?.parentId : undefined;
  if (
    parent &&
    board.nodes.get(parent) &&
    sel.every((id) => board.nodes.get(id)?.parentId === parent)
  ) {
    board.selection.set([parent]);
  } else {
    board.selection.clear();
  }
}

export function attachBoardHierarchy(board: PixiBoard) {
  let normalizing = false;
  const offSelect = board.on("selection:change", () => {
    if (normalizing) return;
    const current = board.selection.get();
    const next = sameLevelSelection(board, current);
    if (next.length !== current.length || next.some((id, i) => id !== current[i])) {
      normalizing = true;
      try {
        board.selection.set(next);
      } finally {
        normalizing = false;
      }
    }
  });
  const frames = trackFrames(board, (changes) =>
    board.transaction(
      "Fit workflow frames",
      () => {
        for (const [id, box] of changes) board.nodes.update(id, box);
      },
      { origin: "frame-fit", recordHistory: false },
    ),
  );
  const offChange = board.on("change", (e) =>
    e.changeSet.origin === "load" ? frames.reset() : frames.changed(e.changeSet),
  );
  frames.reset();
  return () => {
    offSelect();
    offChange();
  };
}
