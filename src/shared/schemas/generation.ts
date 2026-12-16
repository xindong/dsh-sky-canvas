import { z } from "zod";
import { nano, nanoControls, nativeId, seed } from "./image-models.js";

export const protocols = {
  OpenAI: {
    url: "https://api.openai.com/v1",
    auth: "bearer",
    models: ["gpt-image-2.6-flare", "gpt-image-2.6-sunburst"],
  },
  Gemini: {
    url: "https://generativelanguage.googleapis.com/v1beta",
    auth: "x-goog-api-key",
    models: ["gemini-3.1-flash-image", "gemini-3-pro-image", nano],
  },
  Ark: {
    url: "https://ark.cn-beijing.volces.com/api/v3",
    auth: "bearer",
    models: ["doubao-seedream-5-0-pro-260628", "doubao-seedance-2-5-260628", seed],
  },
  ElevenLabs: { url: "https://api.elevenlabs.io/v1", auth: "xi-api-key", models: ["eleven_v4"] },
} as const;
export type Protocol = keyof typeof protocols;
export const auths = ["bearer", "x-api-key", "api-key", "x-goog-api-key", "xi-api-key"] as const;
export function supported(protocol: Protocol): readonly string[] {
  return protocols[protocol].models;
}
export const endpoint = z
  .string()
  .trim()
  .max(512)
  .url()
  .refine((raw) => {
    const u = new URL(raw);
    return (
      !u.username &&
      !u.password &&
      !/[?#]/.test(raw) &&
      (u.protocol === "https:" ||
        (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)))
    );
  })
  .transform((raw) => raw.replace(/\/+$/, ""));
const storedProvider = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(64),
    protocol: z.enum(["OpenAI", "Gemini", "Ark", "ElevenLabs"]),
    base: endpoint,
    auth: z.enum(auths),
    models: z.array(z.string()).max(16),
  })
  .strict();
export type Provider = z.infer<typeof storedProvider>;
export const provider = storedProvider.transform(currentProvider);
export function currentProvider(p: Provider): Provider {
  const allowed = supported(p.protocol);
  const models = [...new Set(p.models.map(nativeId).filter((m) => allowed.includes(m)))];
  return { ...p, models };
}
export const connection = z
  .object({
    config: provider,
    key: z
      .string()
      .trim()
      .regex(/^[!-~]{1,4096}$/)
      .optional(),
    op: z.enum(["save", "verify"]),
  })
  .strict();
export const voices = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
export const controls: Record<string, Record<string, string[]>> = {
  OpenAI: {
    size: ["auto", "1024x1024", "1536x1024", "1024x1536"],
    quality: ["auto", "low", "medium", "high"],
  },
  [nano]: nanoControls,
  [seed]: { size: ["2K", "1K", "1.5K", "4K"] },
  Gemini: { aspectRatio: ["1:1", "16:9", "9:16", "3:2", "2:3"] },
  image: { size: ["2K", "1K", "1.5K"] },
  video: { duration: ["5", "10", "15"], ratio: ["16:9", "9:16", "1:1"] },
  audio: { voice: [] },
};
export function capability(model: string) {
  const kind = model.startsWith("eleven_")
    ? "audio"
    : model.includes("seedance")
      ? "video"
      : "image";
  const options =
    controls[
      model === nano || model === seed
        ? model
        : model.startsWith("gpt-")
          ? "OpenAI"
          : model.startsWith("gemini-")
            ? "Gemini"
            : kind
    ];
  return {
    kind,
    options,
    maxImages:
      kind === "audio" ? 0 : kind === "video" ? 1 : model === nano ? 14 : model === seed ? 10 : 4,
  } as const;
}
const id = z.string().min(1).max(200);
export const requestSchema = z
  .object({
    id: z.uuid(),
    canvasId: id,
    /** An idle or failed generation node to run in place. */
    nodeId: id.optional(),
    providerId: z.uuid(),
    model: id
      .transform(nativeId)
      .refine((m) =>
        Object.values(protocols).some((p) => (p.models as readonly string[]).includes(m)),
      ),
    prompt: z.string().trim().min(1).max(8000),
    sources: z.array(id).max(14),
    params: z.record(z.string(), z.string().max(128)),
    at: z.object({ x: z.number().min(-1e7).max(1e7), y: z.number().min(-1e7).max(1e7) }).optional(),
  })
  .strict()
  .refine((r) => {
    const { options, maxImages, kind } = capability(r.model);
    return (
      r.sources.length <= maxImages &&
      (kind !== "audio" || voices.safeParse(r.params.voice).success) &&
      Object.entries(r.params).every(
        ([k, v]) => Object.hasOwn(options, k) && (k === "voice" || options[k].includes(v)),
      )
    );
  });
export type Input = z.infer<typeof requestSchema>;
export type Job = Input & {
  created: number;
  nodeId: string;
  status:
    | "submitting"
    | "running"
    | "downloading"
    | "retry"
    | "failed"
    | "cancelled"
    | "unknown"
    | "succeeded";
  remote?: string;
  assetId?: string;
  progress?: number;
  http?: number;
};
export const active = (j: Job) => ["submitting", "running", "downloading"].includes(j.status);
export const actionSchema = z.object({
  id: z.uuid(),
  op: z.enum(["cancel", "download", "resume"]),
});
