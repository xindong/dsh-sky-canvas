// Turns a stored job into the official capability's input, and reads media out of its result.
import type { Job } from "../../../shared/schemas/generation.js";
import { capability } from "../../../shared/schemas/model-spec.js";
import { type Params, scenario } from "./compile.js";
export type Reference = { mime: string; bytes: Buffer };

export function request(j: Job, refs: Reference[], picked: Params): { input: Params } {
  const { family } = capability(j.model);
  const prompt = j.prompt;
  const urls = refs.map((r) => "data:" + r.mime + ";base64," + r.bytes.toString("base64"));
  if (family === "elevenlabs")
    return { input: { ...picked, voice_id: j.params.voice, text: prompt } };
  if (family === "gemini") {
    const parts = refs.map((r) => ({
      inlineData: { mimeType: r.mime, data: r.bytes.toString("base64") },
    }));
    return {
      input: {
        contents: [{ parts: [...parts, { text: prompt }] }],
        generationConfig: {
          responseModalities: ["IMAGE"],
          ...(Object.keys(picked).length ? { imageConfig: picked } : {}),
        },
      },
    };
  }
  if (family === "openai")
    return urls.length
      ? { input: { ...picked, prompt, images: urls.map((image_url) => ({ image_url })) } }
      : { input: { ...picked, prompt } };
  if (family === "ark")
    return {
      input: {
        ...picked,
        prompt,
        response_format: "b64_json",
        ...(urls.length ? { image: urls } : {}),
      },
    };
  const step = scenario(j, urls.length) ?? "text";
  const role = (i: number) =>
    step === "reference" ? "reference_image" : i ? "last_frame" : "first_frame";
  const { ratio, duration, ...rest } = picked;
  return {
    input: {
      ...rest,
      duration: Number(duration ?? 5),
      // Frame-driven scenes follow the first picture, so the definition fixes the ratio itself.
      ...(ratio && !step.startsWith("first") ? { ratio } : {}),
      content: [
        { type: "text", text: prompt },
        ...urls.map((url, i) => ({ type: "image_url", image_url: { url }, role: role(i) })),
      ],
    },
  };
}

type Media = { url?: string; bytes?: Buffer };
type Body = {
  data?: Array<{ url?: unknown; b64_json?: unknown }>;
  audio_base64?: unknown;
  candidates?: Array<{ content?: { parts?: Array<Record<string, unknown>> } }>;
};
/** Returns nothing when the answer carries no media. */
export function media(model: string, result: unknown): Media | undefined {
  const body = (result ?? {}) as Body;
  const decode = (data: unknown) =>
    typeof data === "string" && data ? { bytes: Buffer.from(data, "base64") } : undefined;
  const { family } = capability(model);
  if (family === "elevenlabs") return decode(body.audio_base64);
  if (family === "gemini") {
    for (const part of body.candidates?.[0]?.content?.parts ?? []) {
      if (part.thought) continue;
      const inline = (part.inlineData ?? part.inline_data) as { data?: unknown } | undefined;
      const found = decode(inline?.data);
      if (found) return found;
    }
    return;
  }
  const item = body.data?.[0];
  if (typeof item?.url === "string" && item.url.length <= 8192) return { url: item.url };
  return decode(item?.b64_json);
}
