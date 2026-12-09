import { z } from "zod";

export const ASSET_KINDS = [
  "image",
  "video",
  "audio",
  "model",
  "html",
  "markdown",
  "text-file",
  "file",
] as const;
export const assetKindSchema = z.enum(ASSET_KINDS);
export const MAX_ASSET_BYTES = 512 * 1024 * 1024;
export const assetInputSchema = z.object({
  name: z.string().trim().min(1).max(255),
  mime: z.string().trim().min(1).max(255).default("application/octet-stream"),
  kind: assetKindSchema,
  width: z.number().finite().positive().max(100_000).optional(),
  height: z.number().finite().positive().max(100_000).optional(),
  duration: z.number().finite().nonnegative().optional(),
});
export const assetDeleteSchema = z
  .object({ assetIds: z.array(z.string().min(1).max(200)).min(1).max(1000) })
  .strict();
export const assetPlaceSchema = z
  .object({
    x: z.number().finite().min(-10_000_000).max(10_000_000).optional(),
    y: z.number().finite().min(-10_000_000).max(10_000_000).optional(),
  })
  .strict();
