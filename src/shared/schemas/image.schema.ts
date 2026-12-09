import { z } from "zod";

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const imageFileSchema = z
  .file()
  .max(MAX_IMAGE_BYTES)
  .mime([...IMAGE_MIME_TYPES]);

const position = z.number().finite().min(-10_000_000).max(10_000_000);
const dimension = z.number().finite().positive().max(16384);

export const imageGeometrySchema = z
  .object({
    x: position.optional(),
    y: position.optional(),
    width: dimension,
    height: dimension,
  })
  .strict();

export const patchImageSchema = imageGeometrySchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, "At least one geometry field is required");
