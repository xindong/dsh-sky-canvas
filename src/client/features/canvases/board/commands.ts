import type { PixiBoard } from "pixiboardjs";
import type { TextEditorController } from "pixiboardjs/browser";
import { translate } from "../../../i18n/index.ts";
import { copySelection, pasteSelection } from "../../workflows/clipboard.ts";
import { notify } from "../feedback.ts";
import {
  nudgeSelection,
  nudgeStep,
  resetZoom,
  restoreAspectRatio,
  tidyBoard,
  zoomAtCenter,
} from "./editing.ts";
import { escapeSelectionLevel, sameLevelNodes } from "./selectionLevel.ts";
import { fitUncovered } from "./viewport.ts";

let clipboard: ReturnType<typeof copySelection>;
let pasteCount = 0;
export function createCommands(
  board: PixiBoard,
  editor: TextEditorController,
  host: HTMLElement,
  rename: (id: string) => void,
  connections?: { create(source: string, target: string): unknown },
) {
  let isBusy: (id: string) => boolean = () => false;
  const nodeOrChildBusy = (id: string) =>
    isBusy(id) ||
    (board.nodes.get(id)?.type === "frame" &&
      board.nodes.list().some((n) => n.parentId === id && isBusy(n.id)));
  const selectionBusy = () => board.selection.get().some(nodeOrChildBusy);
  const inBusyFrame = () =>
    board.selection.get().some((id) => {
      const parentId = board.nodes.get(id)?.parentId;
      return Boolean(parentId && isBusy(parentId));
    });
  const copy = () => {
    clipboard = copySelection(board);
    pasteCount = 0;
  };
  const remove = () => {
    if (selectionBusy()) return;
    board.transaction("Delete nodes", () => {
      for (const id of board.selection.get())
        if (board.nodes.get(id)) board.nodes.remove(id, { cascade: true });
    });
  };
  const addNote = async (at?: { x: number; y: number }, linkFrom?: string, frameId?: string) => {
    if (frameId && isBusy(frameId)) return;
    const anchor =
      at ?? board.viewport.toWorld({ x: host.clientWidth / 2, y: host.clientHeight / 2 });
    const parentId = frameId && board.nodes.get(frameId)?.type === "frame" ? frameId : undefined;
    const node = await board.nodes.create({
      type: "text",
      ...(parentId ? { parentId } : {}),
      x: anchor.x - 120,
      y: anchor.y - 80,
      width: 240,
      height: 160,
      props: { text: "", variant: "note", tone: "yellow", autoFit: true, align: "left" },
    });
    if (linkFrom && board.nodes.get(linkFrom)) {
      if (parentId) board.connections.create({ source: linkFrom, target: node.id, kind: "data" });
      else connections?.create(linkFrom, node.id);
    }
    if (parentId) board.nodes.expandContainerToFit(parentId);
    board.selection.set([node.id]);
    editor.open(node.id);
  };
  const commands = {
    setBusyCheck: (next: (id: string) => boolean) => {
      isBusy = next;
    },
    copy,
    remove,
    addNote,
    cut: () => {
      if (selectionBusy()) return;
      copy();
      remove();
    },
    paste: () => clipboard && pasteSelection(board, clipboard, 24 * ++pasteCount),
    duplicate: () => {
      if (inBusyFrame()) return;
      return pasteSelection(board, copySelection(board), 24);
    },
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
    canPaste: () => !!clipboard?.nodes.length,
    focusNodes: (ids: string[]) => {
      const present = ids.filter((id) => board.nodes.get(id));
      board.selection.set(present);
      if (present.length) void fitUncovered(board, present, host, {});
    },
    tidy: (frameId?: string | unknown) => {
      const target = typeof frameId === "string" ? frameId : undefined;
      const blocked = target
        ? nodeOrChildBusy(target)
        : board.selection.get().length
          ? selectionBusy()
          : board.nodes.list().some((n) => isBusy(n.id));
      if (blocked) return;
      if (!tidyBoard(board, host, target)) notify(translate("cmd.tidyNeedsTwo"));
    },
    restoreRatio: (id: string) => {
      if (isBusy(id)) return;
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
    else if (mod && name === "a") action = () => board.selection.set(sameLevelNodes(board));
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
        if (!id || isBusy(id)) return;
        if (board.nodes.get(id)?.type === "text") editor.open(id);
        else rename(id);
      };
    else if (name === "escape")
      action = () => {
        editor.close({ commit: true });
        escapeSelectionLevel(board);
      };
    if (action) {
      event.preventDefault();
      void action();
    }
  };
  const guardBusyDelete = (event: KeyboardEvent) => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      (event.target instanceof HTMLElement && event.target.isContentEditable)
    )
      return;
    const name = event.key.toLowerCase();
    if ((name === "delete" || name === "backspace") && selectionBusy()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  host.addEventListener("keydown", guardBusyDelete, true);
  host.addEventListener("keydown", key);
  return {
    ...commands,
    destroy: () => {
      host.removeEventListener("keydown", guardBusyDelete, true);
      host.removeEventListener("keydown", key);
    },
  };
}
export type BoardCommands = ReturnType<typeof createCommands>;
