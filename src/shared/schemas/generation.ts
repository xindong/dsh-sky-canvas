import { z } from "zod";
import { nano, nativeId, seed } from "./image-models.js";
import { capability } from "./model-spec.js";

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
const mappingEntry = z.strictObject({
  model: z.string(),
  id: z.string().trim().min(1).max(512).regex(/^\S+$/u),
});
const mapping = z.strictObject({ enabled: z.boolean(), entries: z.array(mappingEntry).max(16) });
export function mappingError({ protocol, mapping }: Pick<Provider, "protocol" | "mapping">) {
  if (!mapping) return;
  const allowed = supported(protocol);
  const ids = new Map<string, string>();
  for (const entry of mapping.entries) {
    const { model, id } = entry;
    if (!allowed.includes(model) || ids.has(model)) return "model";
    const value = id.trim();
    if (
      !mappingEntry.safeParse(entry).success ||
      (protocol === "Gemini" && value.split("/").some((s) => !s || s === "." || s === ".."))
    )
      return "id";
    ids.set(model, value);
  }
  if (new Set(allowed.map((m) => ids.get(m) ?? m)).size !== allowed.length) return "duplicate";
}
export function mappedId(p: Provider, model: string) {
  if (p.mapping?.enabled) return p.mapping.entries.find((entry) => entry.model === model)?.id;
}
const storedProvider = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(64),
    protocol: z.enum(["OpenAI", "Gemini", "Ark", "ElevenLabs"]),
    base: endpoint,
    auth: z.enum(auths),
    models: z.array(z.string()).max(16),
    mapping: mapping.optional(),
  })
  .strict();
export type Provider = z.infer<typeof storedProvider>;
export const provider = storedProvider.refine((p) => !mappingError(p)).transform(currentProvider);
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
export { capability };

const id = z.string().min(1).max(200);
const base = z
  .object({
    id: z.uuid(),
    canvasId: id.optional(),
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
    params: z.record(z.string(), z.string().trim().max(64)),
    at: z.object({ x: z.number().min(-1e7).max(1e7), y: z.number().min(-1e7).max(1e7) }).optional(),
  })
  .strict();
function valid(r: z.infer<typeof base>) {
  if (!r.canvasId && (r.nodeId || r.at)) return false;
  const { hints, maxImages, kind } = capability(r.model);
  return (
    r.sources.length <= maxImages &&
    (kind !== "audio" || voices.safeParse(r.params.voice).success) &&
    Object.keys(r.params).every((k) => Object.hasOwn(hints, k))
  );
}
export const requestSchema = base.extend({ canvasId: id }).refine(valid);
export const generationSchema = base.refine(valid);
export type Input = z.infer<typeof requestSchema>;
export type GenerationInput = z.infer<typeof generationSchema>;
export type Job = GenerationInput & {
  created: number;
  referenceIds?: string[];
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
  assetIds?: string[];
  /** Assigned inside the server only. Public submission schemas reject this field. */
  flow?: {
    runId: string;
    frameId?: string;
    assets: string[];
    connection?: string;
    model?: import("./workflow.js").FlowModel | null;
  };
  progress?: number;
  http?: number;
  /** Vendor parameters the AI wrote for this job. */
  compiled?: Record<string, unknown>;
  error?: string;
};
export const active = (j: Job) => ["submitting", "running", "downloading"].includes(j.status);
export const actionSchema = z.object({
  id: z.uuid(),
  op: z.enum(["cancel", "download", "resume"]),
});
