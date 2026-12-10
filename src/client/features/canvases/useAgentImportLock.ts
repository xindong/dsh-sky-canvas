import { useEffect, useRef } from "react";
import { translate } from "../../i18n/index.ts";
import { events } from "../../lib/events.ts";
import { holdOperation } from "./feedback.ts";
import { watchImportLock } from "./importLock.ts";

/** Covers and locks the canvas while the backend reads an Agent batch; unlock reconciles once. */
export function useAgentImportLock(canvasId: string | undefined, onUnlocked: () => void) {
  const unlocked = useRef(onUnlocked);
  unlocked.current = onUnlocked;
  useEffect(() => {
    if (!canvasId) return;
    return watchImportLock({
      canvasId,
      events,
      hold: (count) =>
        holdOperation(
          "agent-import",
          translate("import.agentTitle"),
          translate("import.agentSubtitle", { count }),
        ),
      onUnlocked: () => unlocked.current(),
    });
  }, [canvasId]);
}
