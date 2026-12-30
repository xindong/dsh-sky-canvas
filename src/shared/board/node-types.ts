// Source: sky-canvas/packages/protocol/src/node-types.ts (MIT).

import type { JsonValue, NodeTypeDefinition } from "pixiboardjs/core";
import { createTextNodeDefinition, NodeTypeRegistry, TEXT_NOTE_DEFAULTS } from "pixiboardjs/core";

/** 无界画布便签自动字号阶梯（px）：从 24px 起步，随内容增多平滑收至 18px 后自动撑高卡片。 */
export const SKY_TEXT_AUTO_FIT_SIZES = [24, 22, 20, 18] as const;

function applySkyTextDefaults() {
  const sizes = TEXT_NOTE_DEFAULTS.autoFitSizes as number[];
  if (Array.isArray(sizes) && !Object.isFrozen(sizes)) {
    sizes.splice(0, sizes.length, ...SKY_TEXT_AUTO_FIT_SIZES);
  }
}
applySkyTextDefaults();

/**
 * 节点类型的数据侧定义，页面镜像与后台权威 BoardCore 共用同一份，保证两边校验一致。
 * 阶段 0 先用宽松校验：保留已知字段，丢弃非 JSON 值；阶段 3 再按测试页逐类型收紧。
 */
export const NODE_TYPES = [
  "rect",
  "text",
  "image",
  "video",
  "audio",
  "model",
  "html",
  "markdown",
  "text-file",
  "file",
  "processing",
  "frame",
  "llm",
] as const;
export type NodeTypeName = (typeof NODE_TYPES)[number];

type Props = { [key: string]: JsonValue };

/** 25% 缩放时标签仍占 19 个屏幕像素（含间隙），上沿留足空间避免压住框标题与边线。 */
export const FRAME_CONTAINER_PADDING = { top: 88, right: 24, bottom: 24, left: 24 } as const;

const DEFAULTS: Record<NodeTypeName, Props> = {
  frame: { description: "" },
  llm: { status: "idle", prompt: "", output: "", outputFormat: "text" },
  rect: { fill: 0x7c8cf8 },
  text: { text: "" },
  image: { name: "", mimeType: "", size: 0 },
  video: { name: "", mimeType: "", size: 0 },
  audio: { name: "", mimeType: "", size: 0 },
  model: { name: "", mimeType: "", size: 0 },
  html: { name: "", mimeType: "", size: 0 },
  markdown: { name: "", mimeType: "", size: 0 },
  "text-file": { name: "", mimeType: "", size: 0 },
  file: { name: "", mimeType: "", size: 0 },
  processing: { title: "", label: "", message: "", status: "running" },
};

/**
 * 文字在哪、接受哪类素材（pixiboardjs ADR 0021 / 插件 ADR 0019）：简表摘要、画布资料全文、
 * Agent 的 edits 和替换内容时的类型校验都按这里的声明处理。
 * - text 为画布原生便签/文字节点（pixiboardjs ADR 0022），文字存在 props.text；Markdown、HTML、文本文件的文字在原件里。
 * - file（PDF 等任意文件）不限素材类型；rect、processing 没有素材。
 */
const TEXT_CONTENT: Partial<Record<NodeTypeName, NodeTypeDefinition["textContent"]>> = {
  llm: { source: "prop", key: "output" },
  text: { source: "prop", key: "text" },
  markdown: { source: "asset" },
  html: { source: "asset" },
  "text-file": { source: "asset" },
};
const ASSET_KINDS: Partial<Record<NodeTypeName, readonly string[]>> = {
  image: ["image"],
  video: ["video"],
  audio: ["audio"],
  model: ["model"],
  markdown: ["markdown"],
  html: ["html"],
  "text-file": ["text-file"],
};
/** 节点类型的文字位置（不经注册表也能查，页面和资料组装共用） */
export const textContentOf = (type: string): NodeTypeDefinition["textContent"] =>
  TEXT_CONTENT[type as NodeTypeName];

function lenient(type: NodeTypeName): NodeTypeDefinition<Props> {
  return {
    type,
    version: 1,
    ...(TEXT_CONTENT[type] ? { textContent: TEXT_CONTENT[type] } : {}),
    ...(ASSET_KINDS[type] ? { assetKinds: ASSET_KINDS[type] } : {}),
    defaults: DEFAULTS[type],
    ...(type === "frame"
      ? {
          isContainer: true,
          containerPadding: { ...FRAME_CONTAINER_PADDING },
          resize: { mode: "fixed" as const },
        }
      : type === "rect"
        ? {}
        : { resize: { mode: "free" as const } }),
    validate(value): Props {
      const input =
        value && typeof value === "object" && !Array.isArray(value) ? (value as Props) : {};
      return { ...DEFAULTS[type], ...input };
    },
    getBounds(node) {
      return { minX: node.x, minY: node.y, maxX: node.x + node.width, maxY: node.y + node.height };
    },
  };
}

export function createNodeTypeRegistry(): NodeTypeRegistry {
  applySkyTextDefaults();
  const registry = new NodeTypeRegistry();
  for (const type of NODE_TYPES) {
    registry.register(
      type === "text"
        ? (createTextNodeDefinition({
            defaultVariant: "note",
            defaultTone: "yellow",
            defaultAutoFit: true,
          }) as unknown as NodeTypeDefinition<Props>)
        : lenient(type),
    );
  }
  return registry;
}
