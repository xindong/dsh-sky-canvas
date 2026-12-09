import { renderSelection } from "./selection.js";
import { state } from "./state.js";
export const $ = (id) => document.getElementById(id);
export const esc = (text = "") =>
  String(text).replace(
    /[&<>"']/g,
    (s) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[s],
  );
export const icon = (name) => `<i><img src="./icons/${name}.svg" alt="" aria-hidden="true"></i>`;
export const canvas = () => state.canvases.find((item) => item.id === state.canvasId);
export const session = () => state.sessions.find((item) => item.id === state.sessionId);
export function hydrateIcons(root = document) {
  for (const item of root.querySelectorAll("[data-icon]")) {
    item.innerHTML = `<img src="./icons/${esc(item.dataset.icon)}.svg" alt="" aria-hidden="true">`;
    delete item.dataset.icon;
  }
}
export function renderCamera() {
  const { x, y, zoom } = canvas().camera;
  $("world").style.transform = `translate(${x}px,${y}px) scale(${zoom})`;
  $("viewport").style.backgroundPosition = `${x}px ${y}px`;
  $("viewport").style.backgroundSize = `${22 * zoom}px ${22 * zoom}px`;
  positionSelection();
  $("zoom-value").textContent = `${Math.round(zoom * 100)}%`;
}
export function selectedReferences() {
  return canvas()
    .nodes.filter((n) => state.selected.includes(n.id))
    .map((n) => ({
      canvasId: canvas().id,
      nodeId: n.id,
      title: n.title,
      text: n.text || n.colors?.join(" / ") || "",
      image: n.image,
    }));
}
export function composerReferences() {
  return selectedReferences();
}
function renderReferences() {
  const refs = composerReferences();
  $("composer-refs").hidden = !refs.length;
  $("composer-refs").innerHTML = refs
    .map(
      (ref) =>
        `<span class="reference-chip" title="${esc(ref.title)}"><span class="reference-preview">${ref.image ? `<img src="${esc(ref.image)}" alt="${esc(ref.title)}">` : icon("Type")}</span><button type="button" data-action="remove-ref" data-canvas="${esc(ref.canvasId)}" data-node="${esc(ref.nodeId)}" aria-label="移除引用 ${esc(ref.title)}">${icon("X")}</button></span>`,
    )
    .join("");
  $("send").disabled =
    session().pending || !(session().draft?.trim() || state.attachedPlaybooks?.length);
}
export function positionSelection() {
  const nodes = canvas().nodes.filter((n) => state.selected.includes(n.id));
  if (!nodes.length || $("selection-toolbar").hidden) return;
  const c = canvas().camera;
  const view = $("viewport").getBoundingClientRect();
  const toolbar = $("selection-toolbar");
  const minX = Math.min(...nodes.map((n) => n.x)) * c.zoom + c.x;
  const maxX = Math.max(...nodes.map((n) => n.x + n.width)) * c.zoom + c.x;
  const top = Math.min(...nodes.map((n) => n.y)) * c.zoom + c.y;
  const bottom = Math.max(...nodes.map((n) => n.y + n.height)) * c.zoom + c.y;
  const half = (toolbar.offsetWidth || 260) / 2;
  const limit =
    document.querySelector(".composer-dock").getBoundingClientRect().top - view.top - 12;
  toolbar.style.left = `${Math.max(half + 12, Math.min(view.width - half - 12, (minX + maxX) / 2))}px`;
  toolbar.style.top = `${Math.max(60, Math.min(limit - 36, bottom + 36 < limit ? bottom + 8 : top - 65))}px`;
}
export function renderNodes() {
  const kinds = { image: "IMG", note: "TXT", text: "TXT", palette: "配色" };
  $("nodes").innerHTML = canvas()
    .nodes.map((node) => {
      const selected = state.selected.includes(node.id);
      let content = "";
      if (node.type === "image")
        content = `<img draggable="false" class="node-photo" src="${esc(node.image)}" alt="${esc(node.title)}">`;
      else if (node.type === "palette")
        content = `<div class="palette-swatches">${(node.colors || []).map((color) => `<div class="palette-swatch"><span style="background:${esc(color)}"></span><small>${esc(color)}</small></div>`).join("")}</div>`;
      else
        content = `${node.type === "note" ? '<div class="note-paper"></div>' : ""}<div class="note-content"><p>${esc(node.text)}</p></div>`;
      return `<article class="node ${esc(node.type)} tone-${esc(node.tone || "yellow")}${selected ? " selected" : ""}" data-node="${esc(node.id)}" tabindex="0" aria-label="${esc(node.title)}" style="left:${node.x}px;top:${node.y}px;width:${node.width}px;height:${node.height}px;--node-font-size:${node.fontSize || 18}px;text-align:${esc(node.align || "left")}"><header class="node-header"><span class="node-kind">${kinds[node.type] || "FILE"}</span><span class="node-title">${esc(node.title)}</span></header>${content}${selected ? '<span class="node-handle a"></span><span class="node-handle b"></span><span class="node-handle c"></span><span class="node-handle d"></span>' : ""}</article>`;
    })
    .join("");
  $("node-total").textContent = `${canvas().nodes.length} 个节点`;
  renderSelection();
  positionSelection();
  renderReferences();
}
function renderSessions() {
  const query = $("session-search").value.toLocaleLowerCase();
  const items = state.sessions.filter((s) => s.title.toLocaleLowerCase().includes(query));
  $("session-count").textContent = state.sessions.length.toString().padStart(2, "0");
  $("sessions-list").innerHTML =
    items
      .map(
        (s) =>
          `<button class="session-row ${s.id === state.sessionId ? "active" : ""}" data-action="select-session" data-id="${esc(s.id)}" aria-pressed="${s.id === state.sessionId}">${icon(s.pending ? "LoaderCircle" : "MessageSquare")}<div class="session-copy"><div class="session-name">${esc(s.title)}</div><div class="session-meta"><span>${s.pending ? "正在回复" : "刚刚"}</span><span>${s.messages.length} 条消息</span></div></div></button>`,
      )
      .join("") || '<p class="empty-list">没有找到相关对话</p>';
}
function renderMessages() {
  const current = session();
  $("chat-title").textContent = current.title;
  $("composer-session").textContent = current.title;
  $("message-count").textContent = `${current.messages.length} 条消息`;
  $("messages").innerHTML =
    current.messages
      .map(
        (message) =>
          `<article class="message ${message.role}"><div class="message-role">${message.role === "assistant" ? '<span class="assistant-mark">D</span>DeepSeek' : "你"}<time>${esc(message.time || "09:41")}</time></div>${message.refs?.length ? `<div class="message-refs">${message.refs.map((ref) => `<span>↗ ${esc(ref.title)}</span>`).join("")}</div>` : ""}<div class="message-text">${esc(message.text).split(String.fromCharCode(10)).join("<br>")}</div>${message.role === "assistant" ? `<div class="message-actions"><button class="icon-btn small" data-action="copy-message" data-id="${esc(message.id)}" aria-label="复制回复">${icon("Copy")}</button><span class="demo-label">本地演示回复</span></div>` : ""}</article>`,
      )
      .join("") +
      (current.pending
        ? '<div class="pending"><span></span><span></span><span></span>正在整理想法</div>'
        : "") ||
    `<div class="empty-chat">${icon("MessagesSquare")}<p>一个新的对话<br>从画布上的某个想法开始。</p><small>选中的节点会随消息一起发送</small></div>`;
  renderReferences();
  if (document.activeElement !== $("prompt")) $("prompt").value = current.draft || "";
  $("send").disabled =
    current.pending || !(current.draft?.trim() || state.attachedPlaybooks?.length);
  $("send").setAttribute("aria-label", current.pending ? "正在回复" : "发送消息");
}
export function render() {
  $("canvas-title").textContent = canvas().name;
  $("sessions-panel").hidden = !state.showSessions;
  $("sessions-reopen").hidden = state.showSessions;
  $("chat-panel").hidden = !state.showChat;
  $("chat-resizer").hidden = !state.showChat;
  $("chat-toggle").innerHTML = icon(state.showChat ? "PanelRightClose" : "PanelRightOpen");
  $("viewport").classList.toggle(
    "no-grid",
    state.grid === "none" || (!state.grid && !state.showGrid),
  );
  $("viewport").classList.toggle("line-grid", state.grid === "lines");
  $("viewport").dataset.tool = state.tool;
  for (const button of document.querySelectorAll("[data-tool]"))
    button.classList.toggle("active", button.dataset.tool === state.tool);

  renderCamera();
  renderNodes();
  renderSessions();
  renderMessages();
  window.dispatchEvent(new Event("prototype:composer-render"));
  hydrateIcons();
}
let toastTimer;
export function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").hidden = true;
  }, 2800);
}
export function closeMenu() {
  $("popover").hidden = true;
  $("canvas-trigger").setAttribute("aria-expanded", "false");
}
export function menu(anchor, html) {
  const pop = $("popover");
  pop.innerHTML = html;
  pop.hidden = false;
  const rect = anchor.getBoundingClientRect();
  pop.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - pop.offsetWidth - 12))}px`;
  pop.style.top = `${rect.bottom + pop.offsetHeight > window.innerHeight - 12 ? Math.max(12, rect.top - pop.offsetHeight - 8) : rect.bottom + 8}px`;
  hydrateIcons(pop);
}
export function openDialog(title, body, footer = "", onSubmit) {
  closeMenu();
  $("dialog-title").textContent = title;
  $("dialog-body").innerHTML = body;
  $("dialog-footer").innerHTML =
    footer || '<button type="button" class="button" data-action="close-dialog">知道了</button>';
  $("dialog-form").onsubmit = (event) => {
    event.preventDefault();
    if (onSubmit) onSubmit(new FormData(event.currentTarget));
  };
  if (!$("dialog").open) $("dialog").showModal();
  hydrateIcons($("dialog"));
}
