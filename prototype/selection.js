// Mirrors SelectionActions.tsx: one node only; note style controls or media download.

import { record, update } from "./commands.js";
import { $, canvas, icon } from "./render.js";
import { state } from "./state.js";

const tones = [
  ["yellow", "暖黄"],
  ["blue", "雾蓝"],
  ["green", "青绿"],
  ["pink", "柔粉"],
  ["purple", "淡紫"],
  ["neutral", "中性灰"],
];
const sizes = [12, 14, 16, 18, 20, 24, 28, 36, 44, 56, 72, 96, 128];
const button = (action, label, glyph, active = false, extra = "") =>
  `<button type="button" class="icon-btn small" data-action="${action}" aria-label="${label}" title="${label}" aria-pressed="${active}" ${extra}>${icon(glyph)}</button>`;
export function renderSelection() {
  const bar = $("selection-toolbar");
  const n =
    state.selected.length === 1 ? canvas().nodes.find((n) => n.id === state.selected[0]) : null;
  bar.hidden = !n || !!$("node-editor") || !["image", "note", "text"].includes(n.type);
  if (bar.hidden) {
    bar.innerHTML = "";
    return;
  }
  const sep = '<span class="toolbar-divider"></span>';
  if (n.type === "image")
    bar.innerHTML = `<button type="button" data-action="download-node">${icon("Download")}下载</button>`;
  else {
    const note = n.type === "note";
    bar.innerHTML =
      tones
        .map(
          ([tone, label]) =>
            `<button type="button" class="tone-swatch tone-${tone}" data-action="note-tone" data-tone="${tone}" aria-label="${label}" title="${label}" aria-pressed="${note && (n.tone || "yellow") === tone}"></button>`,
        )
        .join("") +
      sep +
      button("note-variant", "便签卡片", "StickyNote", note, 'data-variant="note"') +
      button("note-variant", "无底文字", "Type", !note, 'data-variant="text"') +
      sep +
      (note
        ? `<button type="button" class="auto-size" data-action="note-auto" aria-pressed="${n.autoFit !== false}" title="根据便签大小自动适配字号">自动</button>`
        : "") +
      button("font-smaller", "减小字号", "Minus") +
      '<span class="font-size">' +
      Math.round(n.fontSize || 18) +
      "</span>" +
      button("font-larger", "增大字号", "Plus") +
      sep +
      [
        ["left", "左对齐", "AlignLeft"],
        ["center", "居中对齐", "AlignCenter"],
        ["right", "右对齐", "AlignRight"],
      ]
        .map(([align, label, glyph]) =>
          button(
            "note-align",
            label,
            glyph,
            (n.align || "left") === align,
            `data-align="${align}"`,
          ),
        )
        .join("") +
      sep +
      button("edit-node", "编辑文字", "Pencil");
  }
}
export function selectionAction(action, b) {
  if (
    ![
      "note-tone",
      "note-variant",
      "note-auto",
      "font-smaller",
      "font-larger",
      "note-align",
    ].includes(action)
  )
    return false;
  const n = canvas().nodes.find((n) => n.id === state.selected[0]);
  if (!n) return true;
  record();
  if (action === "note-tone") {
    n.tone = b.dataset.tone;
    n.type = "note";
  }
  if (action === "note-variant") n.type = b.dataset.variant;
  if (action === "note-auto") n.autoFit = n.autoFit === false;
  if (action === "note-align") n.align = b.dataset.align;
  if (action.startsWith("font-")) {
    const current = n.fontSize || 18;
    n.autoFit = false;
    n.fontSize =
      action === "font-larger"
        ? sizes.find((s) => s > current) || 128
        : [...sizes].reverse().find((s) => s < current) || 12;
  }
  update();
  return true;
}
