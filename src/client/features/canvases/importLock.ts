import type { EventsClient } from "../../lib/events.ts";

/**
 * Cindy's importLock, fed by the event stream. `ready` carries the counts that exist when we
 * connect; `importing` events keep them current. Fails open: a stream that is not live means we
 * cannot know, so never keep a canvas locked on a guess. Returns its own disposer.
 */
export function watchImportLock({
  canvasId,
  events,
  hold,
  onUnlocked,
}: {
  canvasId: string;
  events: Pick<EventsClient, "subscribe">;
  /** Locks the board; returns the release. */
  hold: (count: number) => () => void;
  onUnlocked: () => void;
}) {
  let release: (() => void) | undefined;
  const drop = () => {
    if (!release) return;
    release();
    release = undefined;
    onUnlocked();
  };
  const apply = (count: number) => {
    if (count > 0) release = hold(count);
    else drop();
  };
  const off = events.subscribe((event) => {
    if (event.type === "ready") apply(event.importing[canvasId] ?? 0);
    else if (event.type === "importing" && event.canvasId === canvasId) apply(event.count);
    else if (event.type === "status" && event.status === "down") drop();
  });
  return () => {
    off();
    release?.();
  };
}
