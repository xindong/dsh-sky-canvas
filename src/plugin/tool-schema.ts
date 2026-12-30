import type { ParameterSchemaSpec } from "@deepseek-ai/dsh-tools";
import { createCanvasSchemas } from "pixiboardjs/agent-tools/schemas";
import { NODE_TYPES } from "../shared/board/node-types.js";
import { flowFields } from "./flow-fields.js";
import { submitFields } from "./submission.js";
import { FIELD_TEXT, HIDDEN, KIND_TEXT } from "./tool-text.js";

type Node = Record<string, unknown>;
const LIMITS: Record<string, (value: unknown) => string> = {
  minimum: (v) => `≥${v}`,
  maximum: (v) => `≤${v}`,
  minItems: (v) => `至少 ${v} 项`,
  maxItems: (v) => `最多 ${v} 项`,
  maxLength: (v) => `≤${v} 字符`,
  minLength: (v) => `≥${v} 字符`,
};

/** Rewrites one schema node into the subset DSH accepts: limits move into the description, const becomes enum. */
function simplify(input: unknown, trail: string[] = [], name = ""): Node {
  const node = (input ?? {}) as Node;
  const out: Node = {};
  const limits: string[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (LIMITS[key]) limits.push(LIMITS[key](value));
    else if (key === "const") out.enum = [value];
    else if (key === "properties")
      out.properties = Object.fromEntries(
        Object.entries(value as Node)
          .filter(([child]) => !HIDDEN.has(child))
          .map(([child, schema]) => [child, simplify(schema, [...trail, name], child)]),
      );
    else if (key === "items") {
      const { description: _drop, ...item } = simplify(value, trail, name);
      out.items = item;
    } else if (key === "oneOf")
      out.oneOf = (value as unknown[]).map((item) => {
        const { description: _drop, ...variant } = simplify(item, trail, name);
        return variant;
      });
    else out[key] = value;
  }
  const required = out.required;
  if (Array.isArray(required)) {
    delete out.required;
    const props = out.properties as Record<string, Node> | undefined;
    for (const key of required) if (props?.[key]) props[key].required = true;
  }
  if (out.enum && !out.type) out.type = "string";
  if (!out.type && !out.oneOf) out.type = "json";
  const text = FIELD_TEXT[`${trail.at(-1)}.${name}`] ?? FIELD_TEXT[name];
  if (text && (out.type || out.oneOf)) out.description = text;
  if (limits.length) out.description = `${out.description ?? ""}（${limits.join("，")}）`;
  return out;
}

type Variant = { properties: Record<string, Node>; description?: string };
const note = (a: unknown, b: unknown) =>
  [a, b].filter((x, i, all): x is string => !!x && all.indexOf(x) === i).join(" ");

/** Folds `{type, ...}` variants into one object schema; DSH parameters need an object root. */
export function flatten(variants: Variant[], extraTypes: Record<string, string> = {}) {
  const properties: Record<string, Node> = {};
  const kinds: Record<string, string> = {};
  for (const variant of variants) {
    for (const [key, raw] of Object.entries(variant.properties)) {
      const prop = simplify(raw, [], key);
      if (key === "type") {
        const kind = (prop.enum as string[])[0];
        kinds[kind] = KIND_TEXT[kind] ?? "";
        continue;
      }
      const seen = properties[key];
      if (!seen) {
        properties[key] = prop;
        continue;
      }
      seen.description = note(seen.description, prop.description);
      const a = seen.items as Node | undefined;
      const b = prop.items as Node | undefined;
      if (a?.properties && b?.properties) {
        // A field required by one variant (create's type, update's id) is optional for the merged item.
        const merged = {
          ...(b.properties as Record<string, Node>),
          ...(a.properties as Record<string, Node>),
        };
        for (const field of Object.values(merged)) delete field.required;
        a.properties = merged;
      }
    }
  }
  Object.assign(kinds, extraTypes);
  return {
    kinds,
    properties: {
      type: {
        type: "string",
        enum: Object.keys(kinds),
        required: true,
        description: Object.entries(kinds)
          .map(([kind, text]) => `${kind}：${text}`)
          .join("；"),
      },
      ...properties,
    } as Record<string, Node>,
  };
}

const xy = (description: string) => ({
  type: "object",
  description,
  additionalProperties: false,
  properties: {
    x: { type: "number", required: true },
    y: { type: "number", required: true },
  },
});
const viewProperties = {
  scale: { type: "number", description: "type:view 绝对缩放倍率，1 为 100%（0.02–16）" },
  zoom: { type: "number", description: "type:view 相对缩放，2 放大一倍，0.5 缩小一半" },
  center: xy("type:view 把此画布坐标移到视口中央"),
  pan: xy("type:view 视角相对平移的屏幕像素，x 正数向右看，y 正数向下看"),
  fit: { type: "boolean", description: "type:view 缩放到显示全部节点" },
};

const nodeTypes = NODE_TYPES.filter(
  (type) => type !== "processing" && type !== "frame" && type !== "llm",
);
const schemas = createCanvasSchemas({
  nodeTypes,
  reads: ["map", "nodes", "assets"],
  sources: { content: true, url: true, file: true },
});
const variants = (key: "canvas.read" | "canvas.write") =>
  schemas[key].oneOf as unknown as Variant[];

export const readProperties = (canvasId: Node) => {
  const read = createCanvasSchemas({
    nodeTypes: [...NODE_TYPES],
    reads: ["map", "nodes", "assets"],
    sources: { content: true, url: true, file: true },
  });
  const { properties } = flatten(read["canvas.read"].oneOf as unknown as Variant[], {
    flows: "按 query 检索创作流模板，按 id 读取详情",
    files: KIND_TEXT.files,
    canvases: KIND_TEXT.canvases,
  });
  return {
    canvas_id: canvasId,
    ...properties,
    id: { type: "string", description: "创作流模板 ID" },
    query: { type: "string", description: "创作流模板名称关键词" },
  } as unknown as ParameterSchemaSpec;
};
export const writeProperties = (canvasId: Node) => {
  const { properties } = flatten(variants("canvas.write"), {
    flow: "创建或修改框内步骤、保存或展开创作流模板，不执行",
    tidy: KIND_TEXT.tidy,
    view: KIND_TEXT.view,
    generate: "异步生成，按回执 next 长轮询 inspect_aigc",
  });
  return {
    canvas_id: canvasId,
    ...properties,
    ...viewProperties,
    ...flowFields,
    ...submitFields,
    sourceNodeIds: {
      type: "array",
      items: { type: "string" },
      description: "生成参考图节点 ID，按序连线，纯文本传 []",
    },
  } as unknown as ParameterSchemaSpec;
};
