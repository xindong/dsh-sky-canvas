// Source: Cindy sky-canvas board/textEdit.ts beginNodeRename (MIT).
import type { PixiBoard } from "pixiboardjs";
import type { JsonValue } from "pixiboardjs/core";
import { translate } from "../../../i18n/index.ts";
import { mediaContentRect } from "../../previews/cards/media-state.ts";
import { isMedia, type MediaNode, mediaNode } from "../../previews/controls/media-utils.ts";
import { nodeName } from "./labels.ts";

export function renamePatch(node: MediaNode, next: string) {
  if (isMedia(node.type)) return { name: next, props: { ...node.props, name: next } };
  const { name: _legacy, ...rest } = node.props;
  const primary = node.assetRefs?.primary?.assetId;
  const meta = rest.outputMeta as Record<string, Record<string, JsonValue>> | undefined;
  if (node.type === "processing" && primary && meta?.[primary]) {
    return {
      name: next,
      props: { ...rest, outputMeta: { ...meta, [primary]: { ...meta[primary], name: next } } },
    };
  }
  return "name" in node.props ? { name: next, props: rest } : { name: next };
}

/** 名称就地编辑：输入框盖在媒体名称标签的位置，类型标签保留。 */
export function beginNodeRename(
  board: PixiBoard,
  overlay: HTMLElement,
  labels: HTMLElement,
  nodeId: string,
  onDone: () => void,
) {
  const start = mediaNode(board, nodeId);
  if (!start) return;
  overlay.querySelector("[data-node-rename]")?.remove();
  labels.classList.add("is-editing-name");
  const input = document.createElement("input");
  input.dataset.nodeRename = nodeId;
  input.value = input.placeholder = nodeName(start);
  input.maxLength = 160;
  input.spellcheck = false;
  input.setAttribute("aria-label", translate("rename.label"));
  Object.assign(input.style, {
    position: "fixed",
    zIndex: "30",
    height: "22px",
    padding: "0 6px",
    font: "inherit",
    fontSize: "12px",
    color: "var(--dsw-alias-label-primary)",
    background: "var(--dsw-alias-bg-layer-1)",
    border: "1px solid var(--dsw-alias-button-info-fill)",
    borderRadius: "5px",
    outline: "none",
    pointerEvents: "auto",
  });
  const reposition = () => {
    const node = mediaNode(board, nodeId);
    if (!node) return close();
    const origin = board.viewport.toScreen({ x: node.x, y: node.y });
    const scale = board.viewport.get().scale,
      content = mediaContentRect(node);
    const host = overlay.getBoundingClientRect();
    const isFrame = node.type === "frame";
    const left = host.left + origin.x + (isFrame ? 12 : content.x) * scale;
    const width = Math.min(Math.max(180, content.width * scale), 360);
    const top = isFrame
      ? host.top + origin.y + 10 * scale
      : host.top + origin.y + content.y * scale - 24;
    input.style.left = `${Math.max(12, Math.min(innerWidth - width - 12, left))}px`;
    input.style.top = `${Math.max(12, Math.min(innerHeight - 42, top))}px`;
    input.style.width = `${width}px`;
  };
  const offChange = board.on("change", reposition);
  const offViewport = board.on("viewport:change", reposition);
  let closed = false,
    cancelled = false;
  function close() {
    if (closed) return;
    closed = true;
    labels.classList.remove("is-editing-name");
    offChange();
    offViewport();
    window.removeEventListener("resize", reposition);
    input.remove();
    board.focus();
    onDone();
  }
  for (const type of ["pointerdown", "click"])
    input.addEventListener(type, (e) => e.stopPropagation());
  input.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      e.stopPropagation();
    },
    { passive: false },
  );
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      input.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelled = true;
      input.blur();
    }
  });
  input.addEventListener("blur", () => {
    const node = mediaNode(board, nodeId);
    const next = input.value.trim();
    if (!cancelled && node && next && next !== nodeName(node))
      board.transaction("Rename node", () => board.nodes.update(nodeId, renamePatch(node, next)), {
        origin: "ui",
      });
    close();
  });
  overlay.appendChild(input);
  window.addEventListener("resize", reposition);
  reposition();
  requestAnimationFrame(() => {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
}
