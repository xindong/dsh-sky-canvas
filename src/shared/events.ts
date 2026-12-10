import { z } from "zod";

/**
 * Wire protocol of the server → panel event stream (see docs/events.md).
 * Events are hints, never data: a panel reacts by pulling the authoritative state over REST,
 * so a lost, duplicated or reordered event can only cost latency, never correctness.
 */
export const EVENTS_PATH = "/sky-canvas/api/events";

/** What changed, coarse on purpose; each topic maps to one family of REST resources. */
export const TOPICS = ["document", "canvases", "assets", "playbooks", "settings"] as const;
export type Topic = (typeof TOPICS)[number];

export const serverEventSchema = z.discriminatedUnion("type", [
  /** First event on every connection: the ephemeral state a panel cannot pull anywhere else. */
  z.object({ type: z.literal("ready"), importing: z.record(z.string(), z.number().int()) }),
  /** Committed writes, coalesced; revisions and ids are deliberately absent (pull them). */
  z.object({ type: z.literal("changed"), topics: z.array(z.enum(TOPICS)).min(1) }),
  /** Agent imports in flight for one canvas (0 = unlocked). Ephemeral: lives only in memory. */
  z.object({ type: z.literal("importing"), canvasId: z.string(), count: z.number().int() }),
  /** Liveness only, so a buffering proxy or half-dead connection is detectable. */
  z.object({ type: z.literal("ping") }),
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
