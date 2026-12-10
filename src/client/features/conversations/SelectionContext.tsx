import type { SessionId } from "@deepseek-ai/dsh-session/types";
import { useEffect, useState } from "react";
import { translate } from "../../i18n/index.ts";
import { useCanvasState } from "../canvases/state.ts";

/** Report IDs only; the host resolves node content when the user submits a turn. */
export function SelectionContext({ sessionId }: { sessionId?: SessionId }) {
  const canvasId = useCanvasState((state) => state.selectedId);
  const nodes = useCanvasState((state) => state.nodes);
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    if (!sessionId || !canvasId) return;
    const lease = crypto.randomUUID();
    const url = `/sky-canvas/api/selection/${lease}`;
    const controller = new AbortController();
    const report = async () => {
      if (document.hidden || controller.signal.aborted) return;
      try {
        const response = await fetch(url, {
          method: "PUT",
          signal: controller.signal,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sessionId,
            canvasId,
            nodeIds: nodes.map((node) => node.id),
            locale: translate("lang.code"),
          }),
        });
        if (!response.ok) throw new Error(translate("host.selectionFailed"));
        if (!controller.signal.aborted) setError("");
      } catch (cause) {
        if (!controller.signal.aborted) setError(String(cause));
      }
    };
    void report();
    const timer = setInterval(() => void report(), 15_000);
    return () => {
      clearInterval(timer);
      controller.abort();
      void fetch(url, { method: "DELETE", keepalive: true }).catch(() => {});
    };
  }, [sessionId, canvasId, nodes]);
  return error ? (
    <div
      role="alert"
      className="sky:absolute sky:bottom-2 sky:left-3 sky:z-10 sky:text-xs sky:text-danger"
    >
      {error}
    </div>
  ) : null;
}
