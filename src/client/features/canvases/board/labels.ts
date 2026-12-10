// Source: Cindy sky-canvas board/labels.ts (MIT).
import type { PixiBoard } from "pixiboardjs";
import { attachOverlayLayer } from "pixiboardjs/browser";
import { mediaContentRect } from "../../previews/cards/media-state.ts";
import {
  formatTime,
  isMedia,
  type MediaNode,
  mediaNode,
} from "../../previews/controls/media-utils.ts";

const DECLUTTER = { minScale: 0.25, collapseBelowScale: 0.5 };
const KIND_TAG: Record<string, string> = {
  image: "IMG",
  video: "VID",
  audio: "AUD",
  model: "3D",
  html: "HTML",
  markdown: "MD",
  "text-file": "TXT",
  file: "FILE",
};
const DOC_TAG: Record<string, string> = {
  pdf: "PDF",
  doc: "DOC",
  docx: "DOCX",
  xls: "XLS",
  xlsx: "XLSX",
  ppt: "PPT",
  pptx: "PPTX",
  md: "MD",
  markdown: "MD",
  html: "HTML",
  htm: "HTML",
  txt: "TXT",
  log: "LOG",
  csv: "CSV",
  json: "JSON",
  xml: "XML",
  yaml: "YAML",
  yml: "YML",
  js: "JS",
  ts: "TS",
  py: "PY",
  sh: "SH",
  css: "CSS",
  sql: "SQL",
  zip: "ZIP",
};
/** 媒体名称前的类型标签；视频音频有时长时显示时长。 */
export function mediaTag(node: MediaNode): string {
  const ext = (/\.([a-z0-9]{1,8})$/i.exec(String(node.props.name ?? ""))?.[1] ?? "").toLowerCase();
  const plain = ["image", "video", "audio"].includes(node.type);
  if ((node.type === "video" || node.type === "audio") && Number(node.props.duration) > 0)
    return formatTime(Number(node.props.duration));
  return (!plain && DOC_TAG[ext]) || KIND_TAG[node.type] || node.type.toUpperCase();
}
export const nodeName = (node: MediaNode) =>
  typeof node.props.name === "string" && node.props.name
    ? node.props.name
    : (node.name ?? node.type);
const parts = new WeakMap<HTMLElement, { icon: HTMLElement; text: HTMLElement }>();
const iconWidth = (icon?: string) => (icon ? 10 + icon.length * 8 : 0);
const GAP = 5,
  MIN_TEXT = 26,
  LIFT = 19;
type Data = { text: string; icon?: string };

/** 媒体节点上方的类型标签 + 名称；只为可见节点建元素，缩小到 50% 以下只留类型标签。 */
export function attachMediaLabels(
  board: PixiBoard,
  container: HTMLElement,
  wheelSurface: HTMLElement,
) {
  return attachOverlayLayer(board, {
    container,
    wheelSurface,
    itemClassName: "media-label",
    collapsedClassName: "media-label-collapsed",
    item: (raw) => {
      const node = mediaNode(board, raw.id);
      if (!node || !isMedia(node.type)) return undefined;
      const rect = mediaContentRect(node),
        scale = board.viewport.get().scale;
      return {
        anchor: "top-left",
        offset: { x: rect.x * scale, y: rect.y * scale - LIFT },
        scale: "screen",
        declutter: DECLUTTER,
        data: { text: nodeName(node), icon: mediaTag(node) } satisfies Data,
      } as const;
    },
    render: ({ element, placement, node: raw }) => {
      const node = mediaNode(board, raw.id);
      if (!node) return;
      const data = placement.data as Data;
      let own = parts.get(element);
      if (!own || own.icon.parentElement !== element || own.text.parentElement !== element) {
        own = { icon: document.createElement("span"), text: document.createElement("span") };
        own.icon.className = "media-label-icon";
        own.text.className = "media-label-text";
        element.replaceChildren(own.icon, own.text);
        parts.set(element, own);
      }
      element.dataset.nodeId = node.id;
      element.title =
        typeof node.props.previewError === "string" ? node.props.previewError : nodeName(node);
      const available = Math.floor(mediaContentRect(node).width * board.viewport.get().scale);
      const maxWidth = `${Math.max(0, available)}px`;
      if (element.style.maxWidth !== maxWidth) element.style.maxWidth = maxWidth;
      const icon = iconWidth(data.icon);
      const narrow = available < Math.max(icon, data.icon ? 0 : MIN_TEXT);
      if (element.style.visibility !== (narrow ? "hidden" : ""))
        element.style.visibility = narrow ? "hidden" : "";
      if (own.icon.textContent !== (data.icon ?? "")) own.icon.textContent = data.icon ?? "";
      own.icon.hidden = data.icon === undefined;
      const room = available - icon - (data.icon ? GAP : 0);
      if (placement.collapsed || room < MIN_TEXT) {
        own.text.hidden = true;
        return;
      }
      if (own.text.textContent !== data.text) own.text.textContent = data.text;
      own.text.hidden = false;
    },
  });
}
