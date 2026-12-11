import { z } from "zod";

const previewKeySchema = z.string().regex(/^[a-z0-9-]{1,80}$/);
export const previewQuerySchema = z.object({
  key: previewKeySchema,
  fallback: previewKeySchema.optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
export const previewMetaSchema = z.object({
  width: z.number().int().positive().max(8192),
  height: z.number().int().positive().max(8192),
  intrinsicWidth: z.number().finite().positive().max(1_000_000).optional(),
  intrinsicHeight: z.number().finite().positive().max(1_000_000).optional(),
  duration: z.number().finite().nonnegative().optional(),
  pageCount: z.number().int().positive().max(10000).optional(),
});
export type PreviewMeta = z.infer<typeof previewMetaSchema>;
export const MAX_PREVIEW_BYTES = 16 * 1024 * 1024;
