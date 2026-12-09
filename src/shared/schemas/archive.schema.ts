import { z } from "zod";
import { assetInputSchema } from "./asset.schema.js";
import { documentSchema } from "./document.schema.js";

export const archiveManifestSchema = z.object({
  format: z.literal("sky-canvas-archive"),
  version: z.literal(1),
  exportedAt: z.string().optional(),
  canvasName: z.string().max(1000).optional(),
  document: documentSchema
    .pick({ nodes: true, assets: true, metadata: true, viewport: true })
    .extend({
      assets: documentSchema.shape.assets.default([]),
      schemaVersion: z.literal(1).optional(),
      revision: z.number().int().nonnegative().optional(),
    }),
  assets: z.record(
    z.string().min(1).max(200),
    assetInputSchema.partial().extend({
      file: z.string().min(1).max(1000),
      bytes: z.number().int().nonnegative().optional(),
    }),
  ),
});
export type ArchiveManifest = z.infer<typeof archiveManifestSchema>;
