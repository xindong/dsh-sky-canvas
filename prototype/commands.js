// Action names, entry points and shortcuts mirror sky-canvas ContextMenu/runtime.

import { fitCanvas, zoomBy } from "./canvas.js";
import { $, canvas, icon, menu, render, renderNodes, toast } from "./render.js";
import { addNode, save, state } from "./state.js";

let clipboard = [],
  pasteCount = 0;
const histories = new Map();
const history = () => {
  if (!histories.has(state.canvasId)) histories.set(state.canvasId, { past: [], future: [] });
  return histories.get(state.canvasId);
};
export function record() {
  history().past.push(structuredClone(canvas().nodes));
  history().future = [];
}
export function update() {
  save();
  render();
}
const selected = () => canvas().nodes.filter((n) => state.selected.includes(n.id));
const row = (action, label, glyph, extra = "") =>
  `<button type="button" class="menu-item" data-action="${action}" ${extra}>${icon(glyph)}<span>${label}</span></button>`;
export function editNode(id) {
  const node = canvas().nodes.find((n) => n.id === id);
  if (!node || $("node-editor")) return;
  state.selected = [id];
  renderNodes();
  const text = ["note", "text"].includes(node.type);
  const root = [...$("nodes").children].find((el) => el.dataset.node === id);
  const host = root.querySelector(text ? ".note-content" : ".node-title");
  const editor = document.createElement(text ? "textarea" : "input");
  editor.id = "node-editor";
  editor.className = text ? "node-text-editor" : "node-rename-editor";
  editor.setAttribute("aria-label", text ? "编辑文字" : "重命名");
  editor.value = text ? node.text || "" : node.title;
  if (!text) editor.maxLength = 60;
  host.style.visibility = "hidden";
  (text ? root : host.parentElement).append(editor);
  $("selection-toolbar").hidden = true;
  let done = false;
  const finish = (commit) => {
    if (done) return;
    done = true;
    if (commit) {
      const value = text ? editor.value : editor.value.trim();
      if ((text || value) && value !== (text ? node.text : node.title)) {
        record();
        node[text ? "text" : "title"] = value;
      }
    }
    editor.remove();
    host.style.visibility = "";
    update();
  };
  editor.addEventListener("blur", () => finish(true));
  editor.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    }
    if (e.key === "Enter" && (!text || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      finish(true);
    }
  });
  editor.addEventListener("pointerdown", (e) => e.stopPropagation());
  editor.focus();
  editor.select();
}
export function newNote(at) {
  const nodes = canvas().nodes;
  const point =
    at ||
    (nodes.length
      ? {
          x: Math.min(...nodes.map((n) => n.x)),
          y: Math.max(...nodes.map((n) => n.y + n.height)) + 48,
        }
      : { x: 280, y: 160 });
  record();
  const node = addNode("note", {
    ...point,
    width: 280,
    height: 220,
    title: "便签",
    text: "",
    tone: "yellow",
    autoFit: true,
  });
  editNode(node.id);
}
function cloneNodes(nodes, offset) {
  record();
  const copies = structuredClone(nodes).map((n) => ({
    ...n,
    id: crypto.randomUUID(),
    x: n.x + offset,
    y: n.y + offset,
  }));
  canvas().nodes.push(...copies);
  state.selected = copies.map((n) => n.id);
  update();
}
export function downloadNode() {
  const n = selected()[0];
  if (!n?.image) return;
  const a = document.createElement("a");
  a.href = n.image;
  a.download = n.title;
  a.click();
}
export function contextMenu(event) {
  if (event.target.closest("button,input,textarea,.composer-dock,.sessions-panel,.surface")) return;
  event.preventDefault();
  const element = event.target.closest("[data-node]");
  const node = element && canvas().nodes.find((n) => n.id === element.dataset.node);
  if (node && !state.selected.includes(node.id)) state.selected = [node.id];
  renderNodes();
  const sep = '<div class="menu-separator"></div>';
  let content;
  if (node) {
    const text = ["note", "text"].includes(node.type);
    content =
      row("edit-node", text ? "编辑文字" : "重命名", "Pencil") +
      row("copy", "复制", "Copy") +
      row("cut", "剪切", "Scissors") +
      row("duplicate", "复制一份", "CopyPlus") +
      row("copy-name", "复制节点名称", "Type");
    if (node.type === "image")
      content +=
        sep +
        row("download-node", "下载原始文件", "Download") +
        row(
          "reveal-node",
          "在文件夹中显示",
          "FolderOpen",
          'disabled title="原型未接入宿主文件管理器"',
        ) +
        row("restore-ratio", "恢复原比例", "Ratio") +
        row("refresh-preview", "刷新预览", "RefreshCw");
    content += sep + row("delete", "删除", "Trash2");
  } else {
    const r = $("viewport").getBoundingClientRect(),
      c = canvas().camera;
    contextPoint = {
      x: (event.clientX - r.x - c.x) / c.zoom - 140,
      y: (event.clientY - r.y - c.y) / c.zoom - 110,
    };
    content =
      row("new-note-here", "新建便签", "StickyNote") +
      sep +
      (clipboard.length ? row("paste", "粘贴", "Copy") : "") +
      row("undo", "撤销", "Undo2", history().past.length ? "" : "disabled") +
      row("redo", "重做", "Redo2", history().future.length ? "" : "disabled") +
      sep +
      row("tidy", "整理", "LayoutGrid") +
      row("fit", "居中", "Focus") +
      row("reload-canvas", "重新加载画布", "RefreshCw");
  }
  menu(
    {
      getBoundingClientRect: () => ({
        left: event.clientX,
        top: event.clientY,
        bottom: event.clientY,
      }),
    },
    content,
  );
}
let contextPoint;
export function command(action) {
  if (action === "edit-node") editNode(state.selected[0]);
  else if (action === "new-note-here") newNote(contextPoint);
  else if (action === "new-note") newNote();
  else if (action === "copy" || action === "cut") {
    if (!selected().length) return true;
    clipboard = structuredClone(selected());
    pasteCount = 0;
    if (action === "cut") command("delete");
    else toast("已复制节点");
  } else if (action === "paste") {
    if (clipboard.length) cloneNodes(clipboard, 24 * ++pasteCount);
  } else if (action === "duplicate") {
    if (selected().length) cloneNodes(selected(), 24);
  } else if (action === "delete") {
    if (selected().length) {
      record();
      canvas().nodes = canvas().nodes.filter((n) => !state.selected.includes(n.id));
      state.selected = [];
      update();
    }
  } else if (action === "copy-name")
    navigator.clipboard.writeText(selected()[0]?.title || "").catch(() => toast("复制失败"));
  else if (action === "download-node") downloadNode();
  else if (action === "restore-ratio") {
    const n = selected()[0];
    if (!n?.image) return true;
    const image = new Image();
    image.onload = () => {
      record();
      const h = (n.width * image.naturalHeight) / image.naturalWidth;
      n.y += (n.height - h) / 2;
      n.height = h;
      update();
    };
    image.src = n.image;
  } else if (action === "refresh-preview") renderNodes();
  else if (action === "reload-canvas") {
    state.selected = [];
    update();
  } else if (action === "undo" || action === "redo") {
    const h = history(),
      from = action === "undo" ? h.past : h.future,
      to = action === "undo" ? h.future : h.past;
    if (from.length) {
      to.push(structuredClone(canvas().nodes));
      canvas().nodes = from.pop();
      state.selected = [];
      update();
    }
  } else return false;
  return true;
}
export function installCommands() {
  $("viewport").addEventListener("contextmenu", contextMenu);
  window.addEventListener("prototype:edit", (e) => editNode(e.detail));
  window.addEventListener("prototype:new-note", (e) => newNote(e.detail));
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("input,textarea,[contenteditable]") || $("dialog").open) return;
    const meta = e.metaKey || e.ctrlKey,
      key = e.key.toLowerCase();
    let action;
    if (meta)
      action = {
        c: "copy",
        x: "cut",
        v: "paste",
        d: "duplicate",
        z: e.shiftKey ? "redo" : "undo",
        y: "redo",
      }[key];
    if (!meta && !e.altKey && !e.shiftKey && (key === "n" || key === "t")) action = "new-note";
    if (e.key === "Enter" && state.selected.length === 1) action = "edit-node";
    if (["Delete", "Backspace"].includes(e.key)) action = "delete";
    if (action) {
      e.preventDefault();
      command(action);
      return;
    }
    if (meta && key === "a") {
      e.preventDefault();
      state.selected = canvas().nodes.map((n) => n.id);
      renderNodes();
    }
    if (e.key === "Home" || (e.shiftKey && e.key === "1")) {
      e.preventDefault();
      fitCanvas();
    }
    if (meta && ["0", "=", "+", "-"].includes(key)) {
      e.preventDefault();
      zoomBy(key === "0" ? 1 / canvas().camera.zoom : key === "-" ? 1 / 1.18 : 1.18);
    }
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[
      e.key
    ];
    if (delta && selected().length) {
      e.preventDefault();
      record();
      for (const n of selected()) {
        n.x += delta[0] * (e.shiftKey ? 10 : 1);
        n.y += delta[1] * (e.shiftKey ? 10 : 1);
      }
      update();
    }
  });
}
