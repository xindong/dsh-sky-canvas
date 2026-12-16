import { z } from "zod";

const id = z.string().min(1).max(200);
export const submission = z.strictObject({
  intent: z.string().trim().min(1).max(8000).optional(),
  target: id.optional(),
  connectionId: z.uuid().optional(),
  kind: z.enum(["image", "video", "audio"]).optional(),
  fromGenerationId: z.uuid().optional(),
  params: z.record(z.string(), z.string().trim().max(64)).optional(),
  inputs: z
    .array(z.strictObject({ assetId: id }))
    .max(14)
    .optional(),
});
export const boardSubmission = submission
  .omit({ inputs: true })
  .extend({ type: z.literal("generate"), sourceNodeIds: z.array(id).max(14).optional() });
export const cancellation = z.strictObject({ generationId: z.uuid() });
export const inspection = z
  .strictObject({
    generationId: z.uuid().optional(),
    generationIds: z.array(z.uuid()).min(1).max(32).optional(),
    waitSeconds: z.number().int().min(0).max(60).optional(),
    history: z.boolean().optional(),
    target: id.optional(),
    retryDownload: z.boolean().optional(),
    resume: z.boolean().optional(),
  })
  .refine((a) => {
    const ids = new Set([...(a.generationIds ?? []), ...(a.generationId ? [a.generationId] : [])]);
    if (ids.size > 32 || Number(!!a.history) + Number(!!a.target) + Number(!!ids.size) > 1)
      return false;
    if (a.retryDownload || a.resume)
      return !!a.generationId && !a.generationIds && !(a.retryDownload && a.resume);
    return a.waitSeconds === undefined || !!ids.size;
  });
export const resultMedia = z.object({
  assetId: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  kind: z.enum(["image", "video", "audio"]),
  label: z.string(),
});
