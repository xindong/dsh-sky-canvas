import { z } from "zod";
export const playbookInputSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().max(500).optional(),
  whenToUse: z.string().max(800).optional(),
  keywords: z.union([z.string().max(2000), z.array(z.string().max(100)).max(100)]).optional(),
  body: z.string().max(32000).optional(),
});
export const editPlaybookSchema = playbookInputSchema
  .extend({
    op: z.enum(["create", "update", "delete"]),
    id: z.string().trim().min(1).max(64).optional(),
  })
  .strict();
export const searchPlaybookSchema = z
  .object({
    query: z.string().max(200).optional(),
    with_body: z.boolean().optional(),
    limit: z.number().int().min(1).max(20).optional(),
    page: z.number().int().min(1).optional(),
    ids: z.array(z.string().min(1).max(64)).min(1).max(5).optional(),
  })
  .strict();
