import {
  EMPTY_EN,
  EMPTY_ZH,
  EN,
  type Group,
  MIXED_EN,
  MIXED_ZH,
  type Pack,
  ZH,
} from "./hints-data.ts";

export type Hints = {
  /** Text before the example, e.g. "试试："; the whole placeholder when there are no examples. */
  lead: string;
  examples: string[];
};
const pool = (pack: Pack) => [...new Set([...pack.examples, ...pack.suggestions])];

export function groupOf(type: string): Group {
  if (type === "image" || type === "video" || type === "audio" || type === "model") return type;
  if (["text", "rect", "markdown", "text-file", "html"].includes(type)) return "text";
  return "file";
}
export function composerHints(types: string[], options: { empty?: boolean; locale?: string } = {}) {
  const en = options.locale === "en";
  if (!types.length) {
    if (en)
      return options.empty
        ? { lead: "Tell the Agent what to do, e.g. ", examples: EMPTY_EN }
        : { lead: "Tell the Agent what you want, or type / to attach a playbook…", examples: [] };
    return options.empty
      ? { lead: "告诉 Agent 你想做什么，比如：", examples: EMPTY_ZH }
      : { lead: "告诉 Agent 你想做什么，或输入 / 选用秘籍…", examples: [] };
  }
  const groups = new Set(types.map(groupOf));
  const [only] = [...groups];
  const pack =
    groups.size === 1 && only
      ? (en ? EN : ZH)[only][types.length === 1 ? "one" : "many"]
      : en
        ? MIXED_EN
        : MIXED_ZH;
  const lead = en
    ? types.length === 1
      ? "Try: "
      : `For the ${types.length} selected nodes, try: `
    : types.length === 1
      ? "试试："
      : `对选中的 ${types.length} 个节点说点什么，比如：`;
  return { lead, examples: pool(pack) } satisfies Hints;
}
/** The index-th example, wrapping around; undefined when there are none. */
export function exampleAt(hints: Hints, index: number) {
  const count = hints.examples.length;
  return count ? hints.examples[((index % count) + count) % count] : undefined;
}
