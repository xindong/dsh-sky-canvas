import { capability, type Job } from "../../../shared/schemas/generation.js";
import { type Credentials, call, Rejected } from "./transport.js";
export type Reference = { mime: string; bytes: Buffer };
export const tasks = "/contents/generations/tasks";
export async function submit(
  c: Credentials,
  j: Job,
  refs: Reference[],
  signal: AbortSignal,
): Promise<{ url?: string; bytes?: Buffer; remote?: string }> {
  const { model, prompt, params } = j;
  const post = (path: string, payload: unknown) => call(c, path, signal, payload);
  const images = refs.map((r) => "data:" + r.mime + ";base64," + r.bytes.toString("base64"));
  let data: Awaited<ReturnType<typeof call>>;
  switch (c.config.protocol) {
    case "ElevenLabs": {
      const response = await post("/text-to-speech/" + params.voice + "/with-timestamps", {
        model_id: model,
        text: prompt,
      });
      return { bytes: Buffer.from(response.audio_base64, "base64") };
    }
    case "Gemini": {
      const parts = refs.map((r) => ({
        inlineData: { mimeType: r.mime, data: r.bytes.toString("base64") },
      }));
      const response = await post("/models/" + model + ":generateContent", {
        contents: [{ parts: [...parts, { text: prompt }] }],
        generationConfig: { responseModalities: ["IMAGE"], imageConfig: params },
      });
      const partsOut = response.candidates?.[0]?.content?.parts ?? [];
      for (const part of partsOut) {
        if (part.thought) continue;
        const inline = part.inlineData ?? part.inline_data;
        if (typeof inline?.data === "string" && inline.data)
          return { bytes: Buffer.from(inline.data, "base64") };
      }
      throw new Rejected(422);
    }
    case "Ark": {
      if (capability(model).kind === "video") {
        const content = [
          { type: "text", text: prompt },
          ...images.map((url) => ({ type: "image_url", image_url: { url }, role: "first_frame" })),
        ];
        const response = await post(tasks, {
          model,
          content,
          ratio: params.ratio,
          duration: Number(params.duration ?? 5),
        });
        if (
          typeof response.id !== "string" ||
          !/^[\w-]{1,200}$/.test(response.id) ||
          response.id.includes(c.key)
        )
          throw Error("missing task");
        return { remote: response.id };
      }
      data = await post("/images/generations", {
        model,
        prompt,
        ...params,
        response_format: "b64_json",
        image: images.length ? images : undefined,
      });
      break;
    }
    case "OpenAI":
      if (!refs.length) data = await post("/images/generations", { model, prompt, ...params });
      else
        data = await post("/images/edits", {
          model,
          prompt,
          ...params,
          images: images.map((image_url) => ({ image_url })),
        });
  }
  const item = data.data?.[0];
  if (typeof item?.url === "string" && item.url.length <= 8192) return { url: item.url };
  if (!item?.b64_json) throw Error("missing output");
  return { bytes: Buffer.from(item.b64_json, "base64") };
}
