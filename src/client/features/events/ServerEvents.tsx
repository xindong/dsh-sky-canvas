import { type QueryKey, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import type { Topic } from "../../../shared/events.ts";
import { events } from "../../lib/events.ts";

const ROOT = "sky-canvas";
/** Query families each topic invalidates. `document` is the board's own sync, not a query. */
export const TOPIC_QUERIES: Record<Topic, QueryKey[]> = {
  document: [],
  canvases: [[ROOT, "canvases"]],
  assets: [
    [ROOT, "assets"],
    [ROOT, "images"],
  ],
  playbooks: [[ROOT, "playbooks"]],
  settings: [
    [ROOT, "settings"],
    ["generation", "providers"],
  ],
};

/** Mount once under the QueryClientProvider: turns pushed hints into refetches of active queries. */
export function ServerEvents() {
  const queries = useQueryClient();
  useEffect(() => {
    let connectedBefore = false;
    return events.subscribe((event) => {
      if (event.type === "changed") {
        for (const topic of event.topics)
          for (const queryKey of TOPIC_QUERIES[topic]) void queries.invalidateQueries({ queryKey });
      } else if (event.type === "ready") {
        // A reconnect may have missed anything; the first connect already fetched fresh data.
        if (connectedBefore) void queries.invalidateQueries({ queryKey: [ROOT] });
        connectedBefore = true;
      }
    });
  }, [queries]);
  return null;
}
