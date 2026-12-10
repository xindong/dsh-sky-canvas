import { useEffect, useRef } from "react";
import { translate } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";
import { holdOperation } from "./feedback.ts";

const KEY = "agent-import";
const INTERVAL = 600;

/**
 * Cindy's importLock: while the backend is reading an Agent batch, cover and lock the canvas
 * (same status card as local operations). On release `onUnlocked` reconciles once, so the whole
 * batch appears together. Fails open: a failed poll drops the lock rather than trapping the user.
 */
export function useAgentImportLock(canvasId: string | undefined, onUnlocked: () => void) {
  const unlocked = useRef(onUnlocked);
  unlocked.current = onUnlocked;
  useEffect(() => {
    if (!canvasId) return;
    let stopped = false;
    let release: (() => void) | undefined;
    const drop = () => {
      if (!release) return;
      release();
      release = undefined;
      unlocked.current();
    };
    const tick = async () => {
      if (stopped || document.hidden) return;
      try {
        const response = await api["sky-canvas"].api.canvases[":id"].importing.$get({
          param: { id: canvasId },
        });
        if (stopped) return;
        const { count } = await response.json();
        if (count > 0)
          release = holdOperation(
            KEY,
            translate("import.agentTitle"),
            translate("import.agentSubtitle", { count }),
          );
        else drop();
      } catch {
        if (!stopped) drop();
      }
    };
    const timer = setInterval(() => void tick(), INTERVAL);
    void tick();
    return () => {
      stopped = true;
      clearInterval(timer);
      release?.();
    };
  }, [canvasId]);
}
