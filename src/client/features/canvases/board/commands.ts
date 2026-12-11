import type { PixiBoard } from "pixiboardjs";
import type { TextEditorController } from "pixiboardjs/browser";
import type { BoardNode } from "pixiboardjs/core";
import { createNodeId } from "../../../../shared/board/id.ts";
import { translate } from "../../../i18n/index.ts";
import { notify } from "../feedback.ts";
import {
  nudgeSelection,
  nudgeStep,
  resetZoom,
  restoreAspectRatio,
  tidyBoard,
  zoomAtCenter,
} from "./editing.ts";

import { fitUncovered } from "./viewport.ts";

let clipboard: BoardNode[] = [];
let pasteCount = 0;
export function createCommands(
  board: PixiBoard,
  editor: TextEditorController,
  host: HTMLElement,
  rename: (id: string) => void,
  connections?: { create(source: string, target: string): unknown },
) {
  const copy = () => {
    clipboard = board.nodes
      .list()
      .filter((node) => board.selection.get().includes(node.id))
      .map((node) => structuredClone(node));
    pasteCount = 0;
  };
  const remove = () =>
    board.transaction("Delete nodes", () => {
      for (const id of board.selection.get()) board.nodes.remove(id);
    });
  const clone = async (nodes: BoardNode[], offset: number) => {
    const ids: string[] = [];
    for (const node of nodes) {
      const created = await board.nodes.create({
        ...node,
        id: createNodeId(node.type, new Set(board.nodes.list().map((item) => item.id))),
        x: node.x + offset,
        y: node.y + offset,
        zIndex: node.zIndex + 1,
      });
      ids.push(created.id);
    }
    board.selection.set(ids);
  };
  const addNote = async (at?: { x: number; y: number }, linkFrom?: string) => {
    const anchor =
      at ?? board.viewport.toWorld({ x: host.clientWidth / 2, y: host.clientHeight / 2 });
    const node = await board.nodes.create({
      type: "text",
      x: anchor.x - 120,
      y: anchor.y - 80,
      width: 240,
      height: 160,
      props: { text: "", variant: "note", tone: "yellow", autoFit: true, align: "left" },
    });
    if (linkFrom && board.nodes.get(linkFrom)) connections?.create(linkFrom, node.id);
    board.selection.set([node.id]);
    editor.open(node.id);
  };
  const commands = {
    copy,
    remove,
    addNote,
    cut: () => {
      copy();
      remove();
    },
    paste: () => clone(clipboard, 24 * ++pasteCount),
    duplicate: () =>
      clone(
        board.nodes
          .list()
          .filter((node) => board.selection.get().includes(node.id))
          .map((node) => structuredClone(node)),
        24,
      ),
    undo: () => board.history.undo(),
    redo: () => board.history.redo(),
    fit: () => {
      void fitUncovered(
        board,
        board.nodes.list().map((node) => node.id),
        host,
        {},
      );
    },
    canPaste: () => clipboard.length > 0,
    focusNodes: (ids: string[]) => {
      const present = ids.filter((id) => board.nodes.get(id));
      board.selection.set(present);
      if (present.length) void fitUncovered(board, present, host, {});
    },
    tidy: () => {
      if (!tidyBoard(board, host)) notify(translate("cmd.tidyNeedsTwo"));
    },
    restoreRatio: (id: string) => {
      if (!restoreAspectRatio(board, id)) notify(translate("cmd.noRatio"));
    },
  };
  const key = (event: KeyboardEvent) => {
    if (
      !host.contains(document.activeElement) ||
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      (event.target instanceof HTMLElement && event.target.isContentEditable)
    )
      return;
    const mod = event.metaKey || event.ctrlKey,
      name = event.key.toLowerCase();
    let action: (() => unknown) | undefined;
    if (mod && name === "z") action = event.shiftKey ? commands.redo : commands.undo;
    else if (mod && name === "c") action = commands.copy;
    else if (mod && name === "x") action = commands.cut;
    else if (mod && name === "d") action = commands.duplicate;
    else if (mod && name === "a")
      action = () => board.selection.set(board.nodes.list().map((node) => node.id));
    else if (name === "delete" || name === "backspace") action = commands.remove;
    else if (!mod && (name === "n" || name === "t")) action = () => addNote();
    else if (name === "home" || (event.shiftKey && event.key === "!")) action = commands.fit;
    else if (mod && event.key === "0") action = () => resetZoom(board, host);
    else if (mod && (event.key === "=" || event.key === "+"))
      action = () => zoomAtCenter(board, host, 1.18);
    else if (mod && event.key === "-") action = () => zoomAtCenter(board, host, 1 / 1.18);
    else if (name.startsWith("arrow") && board.selection.get().length) {
      const step = nudgeStep(event.shiftKey);
      const d = {
        arrowleft: [-step, 0],
        arrowright: [step, 0],
        arrowup: [0, -step],
        arrowdown: [0, step],
      }[name];
      if (d) action = () => nudgeSelection(board, d[0], d[1]);
    } else if (name === "enter")
      action = () => {
        const id = board.selection.get()[0];
        if (!id) return;
        if (board.nodes.get(id)?.type === "text") editor.open(id);
        else rename(id);
      };
    else if (name === "escape")
      action = () => {
        editor.close({ commit: true });
        board.selection.clear();
      };
    if (action) {
      event.preventDefault();
      void action();
    }
  };
  host.addEventListener("keydown", key);
  return { ...commands, destroy: () => host.removeEventListener("keydown", key) };
}
export type BoardCommands = ReturnType<typeof createCommands>;
