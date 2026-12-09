// Mirrors Cindy Composer: selection thumbnails, attached playbooks, polish, send.
import { $, closeMenu, esc, icon, menu, openDialog, render, session, toast } from "./render.js";
import { save, state } from "./state.js";

state.attachedPlaybooks = [];
state.playbooks ??= [
  { id: "visual", name: "提炼视觉方向", body: "从选中的参考素材中，提炼配色、构图和风格方向。" },
  { id: "compare", name: "对比与改进", body: "对比方案，说明差异并提出改进建议。" },
  { id: "outline", name: "整理创作思路", body: "根据画布素材，整理一份简洁的创作方案。" },
];
state.polishPrompts ??= [{ id: "general", name: "通用润色", body: "保持原意，让表达清晰、具体。" }];
let activePolish = state.polishPrompts[0].id,
  undo = null,
  polishing = false,
  sequence = 0;
const row = (action, label, glyph, extra = "") =>
  `<button type="button" class="menu-item" data-action="${action}" ${extra}>${icon(glyph)}<span>${esc(label)}</span></button>`;
export const playbookContext = () =>
  state.playbooks.filter((p) => state.attachedPlaybooks.includes(p.id));
export const canSend = () =>
  !session().pending && !polishing && !!(session().draft?.trim() || state.attachedPlaybooks.length);
export function renderComposer() {
  $("send").disabled = !canSend();
  $("prompt").readOnly = session().pending || polishing;
  $("polish-run").disabled = session().pending || (!polishing && !session().draft?.trim());
  $("polish-run").setAttribute("aria-label", polishing ? "取消润色" : "润色提示词");
  $("polish-run").title = polishing ? "取消润色" : "润色提示词（本地演示）";
  $("polish-name").textContent =
    state.polishPrompts.find((p) => p.id === activePolish)?.name || "通用润色";
  $("undo-polish").hidden = !undo || undo.sessionId !== state.sessionId || polishing;
  const refs = $("composer-refs");
  for (const n of refs.querySelectorAll(".playbook-chip")) n.remove();
  for (const p of [...playbookContext()].reverse()) {
    const chip = document.createElement("span");
    chip.className = "playbook-chip";
    chip.innerHTML = `<button type="button" class="playbook-open" data-action="playbook-detail" data-id="${esc(p.id)}">${icon("ScrollText")}${esc(p.name)}</button><button type="button" class="playbook-remove" data-action="remove-playbook" data-id="${esc(p.id)}" aria-label="移除秘籍 ${esc(p.name)}">${icon("X")}</button>`;
    refs.prepend(chip);
  }
  refs.hidden = !refs.children.length;
}
function attach(id) {
  if (!state.attachedPlaybooks.includes(id)) state.attachedPlaybooks.push(id);
  save();
  render();
  $("prompt").focus();
}
function playbooks() {
  openDialog(
    "秘籍",
    `<label><input id="playbook-search" type="search" placeholder="搜索秘籍" aria-label="搜索秘籍"></label><div class="playbook-catalog">${state.playbooks.map((p) => row("playbook-detail", p.name, "ScrollText", `data-id="${esc(p.id)}"`)).join("")}</div>`,
    '<button type="button" class="button secondary" disabled title="原型未接入秘籍文件服务">导入</button><button type="button" class="button" data-action="new-playbook">新建秘籍</button>',
  );
}
function playbookDetail(id) {
  const p = state.playbooks.find((p) => p.id === id);
  if (!p) return;
  openDialog(
    p.name,
    `<p>${esc(p.body)}</p>`,
    `<button type="button" class="button secondary" data-action="edit-playbook" data-id="${esc(p.id)}">编辑</button><button type="button" class="button" data-action="attach-playbook" data-id="${esc(p.id)}">引用到对话框</button>`,
  );
}
function editPlaybook(id) {
  const p = state.playbooks.find((p) => p.id === id);
  openDialog(
    p ? "编辑秘籍" : "新建秘籍",
    `<label>名称<input name="name" required value="${esc(p?.name || "")}"></label><label>内容<textarea name="body" required rows="7">${esc(p?.body || "")}</textarea></label>`,
    '<button type="button" class="button secondary" data-action="close-dialog">取消</button><button type="submit" class="button">保存</button>',
    (data) => {
      const item = {
        id: p?.id || crypto.randomUUID(),
        name: String(data.get("name")).trim(),
        body: String(data.get("body")),
      };
      if (p) Object.assign(p, item);
      else state.playbooks.push(item);
      save();
      playbooks();
    },
  );
}
function managePolish() {
  const p = state.polishPrompts.find((p) => p.id === activePolish) || state.polishPrompts[0];
  openDialog(
    "提示词润色",
    `<label>名称<input name="name" required value="${esc(p.name)}"></label><label>润色提示词<textarea name="body" rows="6" required>${esc(p.body)}</textarea></label>`,
    '<button type="submit" class="button">保存</button>',
    (data) => {
      p.name = String(data.get("name"));
      p.body = String(data.get("body"));
      save();
      $("dialog").close();
      renderComposer();
    },
  );
}
async function runPolish() {
  if (polishing) {
    sequence++;
    polishing = false;
    renderComposer();
    return;
  }
  if (!session().draft.trim()) return;
  const text = session().draft,
    target = session(),
    seq = ++sequence;
  polishing = true;
  renderComposer();
  await new Promise((resolve) => setTimeout(resolve, 650));
  if (seq !== sequence) return;
  // Local preview only; production delegates the same action to the host model.
  undo = { sessionId: target.id, text };
  target.draft = text.trim().replace(/\s+/g, " ");
  polishing = false;
  save();
  if (state.sessionId === target.id) {
    $("prompt").value = target.draft;
    render();
  }
  toast("润色交互演示完成，未调用模型");
}
export function composerAction(action, b) {
  if (action === "playbooks") playbooks();
  else if (action === "playbook-detail") playbookDetail(b.dataset.id);
  else if (action === "new-playbook") editPlaybook();
  else if (action === "edit-playbook") editPlaybook(b.dataset.id);
  else if (action === "attach-playbook") {
    attach(b.dataset.id);
    $("dialog").close();
  } else if (action === "remove-playbook") {
    state.attachedPlaybooks = state.attachedPlaybooks.filter((id) => id !== b.dataset.id);
    render();
  } else if (action === "polish-manage") managePolish();
  else if (action === "polish-menu")
    menu(
      b,
      state.polishPrompts
        .map((p) =>
          row(
            "select-polish",
            p.name,
            p.id === activePolish ? "Check" : "Square",
            `data-id="${esc(p.id)}"`,
          ),
        )
        .join(""),
    );
  else if (action === "select-polish") {
    activePolish = b.dataset.id;
    closeMenu();
    renderComposer();
  } else if (action === "polish-run") void runPolish();
  else if (action === "undo-polish") {
    if (undo?.sessionId === state.sessionId) {
      session().draft = undo.text;
      $("prompt").value = undo.text;
      undo = null;
      save();
      render();
    }
  } else return false;
  return true;
}
export function installComposer() {
  window.addEventListener("prototype:composer-render", renderComposer);
  $("prompt").addEventListener("input", () => {
    session().draft = $("prompt").value;
    undo = null;
    save();
    renderComposer();
    const match = /(?:^|\s)\/(\S*)$/.exec($("prompt").value);
    if (match)
      menu(
        $("prompt"),
        state.playbooks
          .filter((p) => p.name.includes(match[1]))
          .map((p) => row("slash-playbook", p.name, "ScrollText", `data-id="${esc(p.id)}"`))
          .join("") || '<p class="menu-help">没有匹配的秘籍</p>',
      );
  });
  $("prompt").addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    const slash = $("popover").querySelector('[data-action="slash-playbook"]');
    if (slash && (e.key === "Enter" || e.key === "Tab")) {
      e.preventDefault();
      slash.click();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      $("send").click();
    }
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest('[data-action="slash-playbook"]');
    if (!b) return;
    session().draft = session().draft.replace(/(?:^|\s)\/\S*$/, "");
    $("prompt").value = session().draft;
    attach(b.dataset.id);
    closeMenu();
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "playbook-search")
      for (const b of $("dialog-body").querySelectorAll(".playbook-catalog button"))
        b.hidden = !b.textContent.includes(e.target.value);
  });
}
