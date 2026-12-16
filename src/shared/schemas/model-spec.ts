// What a model is and takes comes from the official capability definition. The panel only collects
// wishes such as aspect ratio and resolution; the AI compiler turns them into vendor parameters.
import { capabilities } from "@miragari/aigc-capabilities";
import type { CapabilityDef, JsonSchema } from "@miragari/async-exec/core";

export type Kind = "image" | "video" | "audio";
export type Family = "openai" | "gemini" | "ark" | "seedance" | "elevenlabs";
export type Spec = {
  kind: Kind;
  family: Family;
  /** Dropdown choices. "auto" follows the prompt. An empty list denotes a text field. */
  hints: Record<string, string[]>;
  maxImages: number;
};
/** The panel attaches at most this many reference images. */
const MAX_SOURCES = 14;
const ratios = ["auto", "1:1", "3:2", "2:3", "4:3", "3:4", "16:9", "9:16", "21:9"];
const hints: Record<Kind, Record<string, string[]>> = {
  image: { ratio: ratios, resolution: ["auto", "1K", "2K", "4K"] },
  video: {
    ratio: ratios,
    resolution: ["auto", "480p", "720p", "1080p", "4K"],
    duration: ["auto", "5", "10", "15", "30"],
  },
  audio: { voice: [] },
};
const byModel = new Map(capabilities.map((def) => [String(def["x-model"]), def]));

export function definition(model: string): CapabilityDef {
  const def = byModel.get(model);
  if (!def) throw Error("unsupported model");
  return def;
}
function family(id: string): Family {
  if (id.startsWith("image.gpt-")) return "openai";
  if (id.startsWith("image.gemini-")) return "gemini";
  if (id.startsWith("image.seedream-")) return "ark";
  if (id.startsWith("video.seedance-")) return "seedance";
  return "elevenlabs";
}
function maxImages(def: CapabilityDef, group: Family) {
  if (group === "elevenlabs") return 0;
  if (group !== "openai" && group !== "ark") return MAX_SOURCES;
  const [scenario, field] = group === "openai" ? ["edit", "images"] : ["generate", "image"];
  const properties = def.scenarios?.[scenario]?.input?.properties as Record<string, JsonSchema>;
  return Math.min(MAX_SOURCES, Number(properties[field].maxItems));
}
export function capability(model: string): Spec {
  const def = definition(model);
  const group = family(def.id);
  const kind = def.id.split(".")[0] as Kind;
  return { kind, family: group, hints: hints[kind], maxImages: maxImages(def, group) };
}
