import type {
  SessionListState,
  SessionSummary,
} from "@deepseek-ai/dsh-api-session-controller/client";
import type { SessionId } from "@deepseek-ai/dsh-session/types";

/** Match DSH's sidebar: side/subagent sessions highlight their visible ancestor. */
export function currentSidebarSession(list: SessionListState): SessionId | undefined {
  let session = Object.values(list.byId).find((row) => (row.retainedBy.mainView ?? 0) > 0);
  const seen = new Set<SessionId>();
  while (
    (session?.origin === "subagent" || session?.origin === "side") &&
    session.parentId !== undefined &&
    !seen.has(session.id)
  ) {
    seen.add(session.id);
    const parent: SessionSummary | undefined = list.byId[session.parentId];
    if (!parent) break;
    session = parent;
  }
  return session?.id;
}
