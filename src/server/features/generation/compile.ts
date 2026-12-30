// The official router lets an AI write the vendor parameters, checked against the definition.
import { createRouter, formToIntent, type LlmAdapter } from "@miragari/aigc-router";
import type { Job } from "../../../shared/schemas/generation.js";
import { capability, definition, type Family } from "../../../shared/schemas/model-spec.js";

export type Params = Record<string, unknown>;
/** Resolves the model that compiles parameters for work on one canvas. */
export type Compiler = (
  canvasId?: string,
  sessionId?: string,
  pinned?: import("../../../shared/schemas/workflow.js").FlowModel | null,
) => Promise<LlmAdapter | undefined>;
export class CompileError extends Error {}

// Only settings are taken from the answer; prompt, pictures and model stay as the user chose them.
const settings: Record<Family, string[]> = {
  openai: ["size", "quality", "background", "output_format", "output_compression", "moderation"],
  gemini: ["aspectRatio", "imageSize"],
  ark: ["size", "output_format", "watermark", "optimize_prompt_options"],
  seedance: ["resolution", "ratio", "duration", "generate_audio", "watermark"],
  elevenlabs: ["output_format", "language_code", "voice_settings", "seed"],
};
const rules = [
  "每次只生成一个结果，不要设置张数大于 1。",
  "除非用户要求，关闭水印。",
  "视频未指定时长时用 5 秒。",
  "语音输出格式只能是 mp3。",
].join("\n");

export function scenario(j: Job, refs: number) {
  const { family } = capability(j.model);
  if (family === "openai") return refs ? "edit" : "generate";
  if (family === "ark") return "generate";
  if (family === "seedance")
    return ["text", "first_frame", "first_last_frame"][refs] ?? "reference";
}
export async function compile(
  llm: LlmAdapter | undefined,
  j: Job,
  refs: number,
  signal: AbortSignal,
): Promise<Params> {
  const { voice, ratio, resolution, duration } = j.params;
  if (!llm) {
    // Without a model, a stated wish cannot be honoured; better to stop before anything is billed.
    if (ratio || resolution || duration) throw new CompileError("没有可用的 DSH 模型来编译参数");
    return {};
  }
  const def = definition(j.model);
  const step = scenario(j, refs);
  const target = step ? def.id + "#" + step : def.id;
  const router = createRouter({
    capabilities: [def],
    llm,
    includeExperimental: true,
    compileHints: rules,
  });
  const plan = await router.plan({
    ...formToIntent({
      target,
      prompt: j.prompt,
      ratio,
      resolution,
      ...(Number(duration) ? { durationSec: Number(duration) } : {}),
      extraNotes: [
        duration && !Number(duration) ? "时长：" + duration : "",
        voice && "voice_id=" + voice,
      ]
        .filter(Boolean)
        .join("；"),
      assets: Array.from({ length: refs }, (_, i) => ({ kind: "image", url: "ref:" + i })),
    }),
    signal,
  });
  if (plan.status !== "ready")
    throw new CompileError(plan.status === "need_input" ? plan.summary : plan.message);
  let input = plan.input as Params;
  if (capability(j.model).family === "gemini")
    input = ((input.generationConfig as Params | undefined)?.imageConfig ?? {}) as Params;
  const picked = Object.fromEntries(
    settings[capability(j.model).family].flatMap((key) =>
      input[key] === undefined ? [] : [[key, input[key]]],
    ),
  );
  // Results are stored as MP3.
  if (capability(j.model).family === "elevenlabs")
    if (!String(picked.output_format ?? "mp3").startsWith("mp3")) delete picked.output_format;
  return picked;
}
