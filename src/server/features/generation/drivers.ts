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

type Media = { url?: string; bytes?: Buffer | Buffer[] };
type Body = {
  data?: Array<{ url?: unknown; b64_json?: unknown }>;
  audio_base64?: unknown;
  candidates?: Array<{ content?: { parts?: Array<Record<string, unknown>> } }>;
};
/** Returns nothing when the answer carries no media. */
export function media(model: string, result: unknown): { url?: string; bytes?: Buffer } | undefined;
export function media(model: string, result: unknown, multiple: boolean): Media | undefined;
export function media(model: string, result: unknown, multiple = false): Media | undefined {
  const body = (result ?? {}) as Body;
  const decode = (data: unknown) =>
    typeof data === "string" && data ? { bytes: Buffer.from(data, "base64") } : undefined;
  const { family } = capability(model);
  if (family === "elevenlabs") return decode(body.audio_base64);
  const images: Buffer[] = [];
  if (family === "gemini") {
    const candidates = multiple ? body.candidates : body.candidates?.slice(0, 1);
    for (const part of candidates?.flatMap((c) => c.content?.parts ?? []) ?? []) {
      if (part.thought) continue;
      const inline = (part.inlineData ?? part.inline_data) as { data?: unknown } | undefined;
      const found = decode(inline?.data);
      if (found) {
        if (!multiple) return found;
        images.push(found.bytes);
      }
    }
    return images.length ? { bytes: images } : undefined;
  }
  // Keep signed links inside the existing encrypted download column across restarts.
  if (multiple && body.data && body.data.length > 1 && body.data.some((d) => d.url)) {
    if (
      !body.data.every((d) => typeof d.url === "string" && d.url.length > 0 && d.url.length <= 8192)
    )
      throw Error("inconsistent_results");
    return { url: JSON.stringify(body.data.map((d) => d.url)) };
  }
  const item = body.data?.[0];
  if (typeof item?.url === "string" && item.url.length <= 8192) return { url: item.url };
  if (!multiple) return decode(item?.b64_json);
  for (const entry of body.data ?? []) {
    const image = decode(entry.b64_json);
    if (image) images.push(image.bytes);
  }
  return images.length ? { bytes: images } : undefined;
}
