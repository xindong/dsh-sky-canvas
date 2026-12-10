import { z } from "zod";

/**
 * Wire protocol of the server → panel event stream (see docs/events.md).
 * Events are hints, never data: a panel reacts by pulling the authoritative state over REST,
 * so a lost, duplicated or reordered event can only cost latency, never correctness.
 */
export const EVENTS_PATH = "/sky-canvas/api/events";
/** Query parameter naming this page, so the stream doubles as its presence and command inbox. */
export const CLIENT_PARAM = "clientId";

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
  /**
   * Addressed to one page (its `clientId`): "open this canvas and ack". Unlike the hints above this
   * is a command that must be answered, so it is also returned by the polling fallback and the
   * page de-duplicates by id (docs/events.md, "命令").
   */
  z.object({ type: z.literal("command"), id: z.string().uuid(), canvasId: z.string() }),
  /** Liveness only, so a buffering proxy or half-dead connection is detectable. */
  z.object({ type: z.literal("ping") }),
]);
export type ServerEvent = z.infer<typeof serverEventSchema>;
