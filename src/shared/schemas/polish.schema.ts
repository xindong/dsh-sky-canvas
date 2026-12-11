import { z } from "zod";

export const polishSchema = z.object({
  sessionId: z.string().min(1).max(200),
  text: z.string().trim().min(1).max(12_000),
});
