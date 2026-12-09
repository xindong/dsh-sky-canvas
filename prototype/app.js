import "./theme.js";
import { fitCanvas, initCanvas } from "./canvas.js";
import { command, installCommands, record, update } from "./commands.js";
import {
  canSend,
  composerAction,
  installComposer,
  playbookContext,
  renderComposer,
} from "./composer.js";
import {
  $,
  canvas,
  closeMenu,
  composerReferences,
  esc,
  icon,
  menu,
  openDialog,
  render,
  session,
  toast,
} from "./render.js";
import { selectionAction } from "./selection.js";
import {
  addNode,
  createCanvas,
  createSession,
  save,
  selectCanvas,
  selectSession,
  sendMessage,
  state,
} from "./state.js";

const row = (action, label, glyph = "Square", extra = "") =>
  `<button type="button" class="menu-item" data-action="${action}" ${extra}>${icon(glyph)}<span>${esc(label)}</span></button>`;
const separator = '<div class="menu-separator"></div>';
const unavailable = 'disabled title="HTML 原型尚未接入正式文件服务"';
let renameId,
  deleteId,
  assetSelection = [];
function canvasMenu() {
  const list = state.canvases
    .map(
      (c) =>
        `<div class="canvas-menu-row">${renameId === c.id ? `<form class="canvas-rename" data-canvas="${esc(c.id)}"><input name="name" aria-label="画布名称" maxlength="60" required value="${esc(c.name)}"><button type="submit" aria-label="保存">${icon("Check")}</button></form>` : row("select-canvas", c.name, c.id === state.canvasId ? "Check" : "Square", `data-id="${esc(c.id)}"`)}${renameId === c.id ? "" : `<button type="button" class="icon-btn small" data-action="rename-canvas" data-id="${esc(c.id)}" aria-label="重命名">${icon("Pencil")}</button><button type="button" class="icon-btn small" data-action="delete-canvas" data-id="${esc(c.id)}" aria-label="${deleteId === c.id ? "再次点击删除" : "删除画布"}" title="${deleteId === c.id ? "再次点击删除" : "删除画布"}" data-confirm="${deleteId === c.id}">${icon("Trash2")}</button>`}</div>`,
    )
    .join("");
  menu(
    $("canvas-trigger"),
    `${row("new-canvas", "新建画布", "Plus") + separator + list + separator}<div class="archive-actions">${row("export-png", "导出 PNG", "Image", unavailable)}${row("export-zip", "导出画布", "Download", unavailable)}${row("import-zip", "导入画布", "Upload", unavailable)}</div>`,
  );
  $("canvas-trigger").setAttribute("aria-expanded", "true");
  $("popover").querySelector(".canvas-rename input")?.focus();
}
function assetPanel() {
  const sources = [
    { id: "alpine", title: "山间湖泊", image: "./assets/alpine.jpg" },
    { id: "forest", title: "森林光线", image: "./assets/forest.jpg" },
    ...(state.libraryAssets || []),
  ];
  openDialog(
    "素材",
    `<div class="asset-panel-tools"><input id="asset-search" placeholder="搜索素材" aria-label="搜索素材"><button type="button" class="button secondary" data-action="asset-import">${icon("Upload")}导入素材</button></div><div class="assets-grid">${sources.map((a) => `<button type="button" class="asset-option" data-action="asset-select" data-id="${esc(a.id)}" aria-pressed="${assetSelection.includes(a.id)}"><img src="${esc(a.image)}" alt="${esc(a.title)}"><span>${esc(a.title)}</span></button>`).join("")}</div>`,
    `<button type="button" class="button secondary" disabled title="示例素材不可删除">删除</button><button type="button" class="button" data-action="asset-place" ${assetSelection.length ? "" : "disabled"}>放入画布</button>`,
  );
}
function settings(section = "general") {
  const choice = (key, label, options) =>
    `<div class="setting-item"><span>${label}</span><div class="theme-options">${options.map(([value, text]) => `<button type="button" data-action="general-setting" data-key="${key}" data-value="${value}" aria-pressed="${(state[key] || defaults[key]) === value}">${text}</button>`).join("")}</div></div>`;
  const tabs = `<div class="settings-tabs">${row("settings-general", "通用", "Settings2")}${row("settings-send", "发送", "Send")}</div>`;
  const body =
    section === "general"
      ? choice("grid", "背景网格", [
          ["dots", "点阵"],
          ["lines", "线格"],
          ["none", "无"],
        ]) +
        choice("snap", "吸附", [
          ["nodes", "对齐节点"],
          ["grid", "对齐网格"],
          ["none", "关闭"],
        ]) +
        choice("motion", "动画", [
          ["system", "跟随系统"],
          ["full", "完整"],
          ["reduce", "减少"],
        ]) +
        choice("wheel", "滚轮", [
          ["trackpad", "触控板"],
          ["mouse", "鼠标"],
        ])
      : `<label>你的偏好<textarea name="preferences" rows="6">${esc(state.preferences || "")}</textarea></label>`;
  openDialog(
    "设置",
    `${tabs}<div class="settings-content">${body}</div>`,
    section === "send" ? '<button type="submit" class="button">保存</button>' : undefined,
    (data) => {
      state.preferences = String(data.get("preferences") || "");
      save();
      $("dialog").close();
    },
  );
}
const defaults = { grid: "dots", snap: "nodes", motion: "system", wheel: "trackpad" };
async function send() {
  if (!canSend()) return;
  const current = session(),
    text = current.draft;
  const refs = composerReferences(),
    books = playbookContext();
  const promise = sendMessage(text, refs, books);
  // Cindy clears the instruction and attached playbooks, and keeps node selection.
  state.attachedPlaybooks = [];
  update();
  await promise;
  if (state.sessionId === current.id) $("messages").scrollTop = $("messages").scrollHeight;
}
const actions = {
  "canvas-menu": () => {
    if (!$("popover").hidden) {
      closeMenu();
      return;
    }
    renameId = deleteId = undefined;
    canvasMenu();
  },
  "new-canvas": () => {
    createCanvas(`画布 ${state.canvases.length + 1}`);
    closeMenu();
  },
  "select-canvas": (b) => {
    selectCanvas(b.dataset.id);
    closeMenu();
  },
  "rename-canvas": (b) => {
    renameId = b.dataset.id;
    deleteId = undefined;
    canvasMenu();
  },
  "delete-canvas": (b) => {
    if (deleteId !== b.dataset.id) {
      deleteId = b.dataset.id;
      canvasMenu();
      return;
    }
    const id = deleteId;
    state.canvases = state.canvases.filter((c) => c.id !== id);
    if (!state.canvases.length) createCanvas("画布 1");
    else if (state.canvasId === id) selectCanvas(state.canvases[0].id);
    deleteId = undefined;
    update();
    canvasMenu();
  },
  sessions: () => {
    state.showSessions = !state.showSessions;
    update();
  },
  chat: () => {
    state.showChat = !state.showChat;
    update();
  },
  workspace: () => $("viewport").focus(),
  "new-session": () => {
    createSession();
    $("prompt").value = "";
    $("prompt").focus();
  },
  "select-session": (b) => {
    selectSession(b.dataset.id);
    $("prompt").value = session().draft || "";
    $("messages").scrollTop = $("messages").scrollHeight;
  },
  "remove-ref": (b) => {
    state.selected = state.selected.filter((id) => id !== b.dataset.node);
    update();
  },
  upload: () => {
    $("file-input").dataset.library = "";
    $("file-input").click();
  },
  assets: () => {
    assetSelection = [];
    assetPanel();
  },
  "asset-import": () => {
    $("file-input").dataset.library = "true";
    $("file-input").click();
  },
  "asset-select": (b) => {
    assetSelection = assetSelection.includes(b.dataset.id)
      ? assetSelection.filter((id) => id !== b.dataset.id)
      : [...assetSelection, b.dataset.id];
    assetPanel();
  },
  "asset-place": () => {
    const sources = [
      { id: "alpine", title: "山间湖泊", image: "./assets/alpine.jpg" },
      { id: "forest", title: "森林光线", image: "./assets/forest.jpg" },
      ...(state.libraryAssets || []),
    ];
    record();
    let x = 280;
    for (const a of sources.filter((a) => assetSelection.includes(a.id))) {
      addNode("image", { x, y: 160, title: a.title, image: a.image });
      x += 320;
    }
    $("dialog").close();
    fitCanvas();
  },
  tidy: () => {
    const chosen =
      state.selected.length >= 2
        ? canvas().nodes.filter((n) => state.selected.includes(n.id))
        : canvas().nodes;
    if (chosen.length < 2) {
      toast("至少需要两个节点才能整理");
      return;
    }
    record();
    let x = 280,
      y = 120,
      height = 0;
    for (const n of chosen) {
      if (x > 280 && x + n.width > 1050) {
        x = 280;
        y += height + 64;
        height = 0;
      }
      n.x = x;
      n.y = y;
      x += n.width + 40;
      height = Math.max(height, n.height);
    }
    update();
    fitCanvas();
  },
  fit: fitCanvas,
  settings: () => settings(),
  "settings-general": () => settings(),
  "settings-send": () => settings("send"),
  "general-setting": (b) => {
    state[b.dataset.key] = b.dataset.value;
    state.showGrid = state.grid !== "none";
    update();
    settings();
  },
  "close-dialog": () => $("dialog").close(),
  send,
  "copy-message": (b) =>
    navigator.clipboard
      .writeText(session().messages.find((m) => m.id === b.dataset.id)?.text || "")
      .catch(() => toast("复制失败")),
  about: () =>
    openDialog(
      "无界画布",
      "<p>HTML 交互原型。画布操作以 Cindy 无界画布为准，使用 DSH 主题颜色。模型回复为本地演示；归档、宿主文件管理器等未接入的入口保留原位置并禁用。</p>",
    ),
};
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (b?.disabled) return;
  if (b) {
    const action = b.dataset.action;
    if (!["canvas-menu", "rename-canvas", "delete-canvas", "polish-menu"].includes(action))
      closeMenu();
    if (selectionAction(action, b) || command(action) || composerAction(action, b)) return;
    actions[action]?.(b);
    return;
  }
  if (!e.target.closest("#popover")) closeMenu();
});
document.addEventListener("submit", (e) => {
  if (!e.target.matches(".canvas-rename")) return;
  e.preventDefault();
  const c = state.canvases.find((c) => c.id === e.target.dataset.canvas);
  let name = String(new FormData(e.target).get("name") || "")
    .trim()
    .slice(0, 60);
  if (!name) return;
  const base = name;
  let n = 2;
  while (
    state.canvases.some(
      (x) => x.id !== c.id && x.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
    )
  )
    name = `${base.slice(0, 55)} ${n++}`;
  c.name = name;
  renameId = undefined;
  update();
  canvasMenu();
});
$("session-search").addEventListener("input", render);
$("file-input").addEventListener("change", async (e) => {
  const library = e.target.dataset.library === "true";
  for (const file of e.target.files) {
    if (!file.type.startsWith("image/")) {
      toast("HTML 原型暂只预览图片文件");
      continue;
    }
    const image = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
    if (library) {
      state.libraryAssets ??= [];
      state.libraryAssets.push({ id: crypto.randomUUID(), title: file.name, image });
      save();
    } else {
      record();
      const nodes = canvas().nodes;
      addNode("image", {
        x: nodes.length ? Math.min(...nodes.map((n) => n.x)) : 280,
        y: nodes.length ? Math.max(...nodes.map((n) => n.y + n.height)) + 48 : 160,
        title: file.name,
        image,
      });
    }
  }
  e.target.value = "";
  if (library) assetPanel();
  else fitCanvas();
});
document.addEventListener("input", (e) => {
  if (e.target.id === "asset-search") {
    for (const b of $("dialog-body").querySelectorAll(".asset-option"))
      b.hidden = !b.textContent.includes(e.target.value);
  }
});
window.addEventListener("prototype:change", render);
$("dialog").addEventListener("click", (e) => {
  if (e.target !== $("dialog")) return;
  const r = $("dialog").getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
    $("dialog").close();
});
if (innerWidth < 850) state.showChat = false;
initCanvas();
installCommands();
installComposer();
render();
renderComposer();
