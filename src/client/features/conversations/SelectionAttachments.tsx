import type { SessionId } from "@deepseek-ai/dsh-session/types";
import { useEffect, useState } from "react";
import { useCanvasState } from "../canvases/state.ts";
import type { HostServices } from "../workbench/host.ts";

export function SelectionAttachments({
  host,
  sessionId,
}: {
  host: HostServices;
  sessionId?: SessionId;
}) {
  const selection = useCanvasState((state) => state.images);
  const [bridge, setBridge] = useState<ReturnType<HostServices["bridge"]>>();
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    setBridge(undefined);
    if (!sessionId) return;
    let held: ReturnType<HostServices["retain"]>;
    try {
      held = host.retain(sessionId);
    } catch (cause) {
      setError(String(cause));
      return;
    }
    let active = true;
    let attached: ReturnType<HostServices["bridge"]> | undefined;
    void held.ready
      .then(() => {
        if (!active) return;
        attached = host.bridge(held, (id) => useCanvasState.getState().deselect(id));
        setBridge(attached);
      })
      .catch((cause: unknown) => {
        if (active) setError(String(cause));
      });
    return () => {
      active = false;
      attached?.dispose();
      held.release();
    };
  }, [host, sessionId]);
  useEffect(() => {
    if (!bridge) return;
    let active = true;
    void bridge.replace(selection).catch((cause: unknown) => {
      if (active) setError(String(cause));
    });
    return () => {
      active = false;
    };
  }, [bridge, selection]);
  return error ? (
    <div
      className="sky:pointer-events-auto sky:absolute sky:bottom-2 sky:left-3 sky:right-[calc(var(--chat-width)+12px)] sky:z-10 sky:px-3 sky:py-2 sky:rounded-[6px] sky:bg-surface sky:border-[0.5px] sky:border-border sky:text-xs sky:[&_button]:[font:inherit] sky:[&_button]:text-inherit sky:[&_button]:border-0 sky:[&_button]:bg-transparent sky:[&_button]:ml-3 sky:[&_button]:cursor-pointer"
      role="alert"
    >
      {error}
      <button type="button" onClick={() => setError("")}>
        关闭
      </button>
    </div>
  ) : null;
}
