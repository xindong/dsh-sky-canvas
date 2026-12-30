import { z } from "zod";
import { NODE_TYPES } from "../board/node-types.js";

const id = z.string().min(1).max(200);
const position = z.number().finite().min(-10_000_000).max(10_000_000);
const size = z.number().finite().positive().max(100_000);
export const nodeSchema = z
  .object({
    id,
    type: z.enum([...NODE_TYPES, "connection"]),
    parentId: id.optional(),
    typeVersion: z.literal(1),
    name: z.string().max(1000).optional(),
    x: position,
    y: position,
    width: size,
    height: size,
    rotation: z.number().finite(),
    zIndex: z.number().finite(),
    locked: z.boolean().optional(),
    visible: z.boolean().optional(),
    assetRefs: z
      .record(
        z.string(),
        z
          .object({
            assetId: id,
            variant: z
              .union([
                z.enum(["original", "preview", "waveform"]),
                z.templateLiteral(["preview-", z.string()]),
              ])
              .optional(),
          })
          .catchall(z.json()),
      )
      .optional(),
    fit: z.enum(["contain", "cover", "stretch"]).optional(),
    props: z.json(),
  })
  .strict();
export const assetSchema = z
  .object({ id, kind: z.string().min(1), metadata: z.record(z.string(), z.json()).optional() })
  .catchall(z.json());
export const documentSchema = z
  .object({
    schemaVersion: z.literal(1),
    revision: z.number().int().nonnegative(),
    nodes: z.array(nodeSchema).max(100_000),
    assets: z.array(assetSchema).max(100_000),
    viewport: z
      .object({
        offset: z.object({ x: position, y: position }),
        scale: z.number().finite().positive().max(1000),
      })
      .optional(),
    metadata: z.record(z.string(), z.json()).optional(),
  })
  .strict();
export const saveDocumentSchema = z
  .object({
    baseRevision: z.number().int().nonnegative(),
    document: documentSchema,
  })
  .strict();
