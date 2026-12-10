import { useCallback, useEffect, useRef } from "react";
import type { ReadyBoard } from "./BoardSurface.tsx";

type Target = { canvasId: string; assetId: string };

/** Jump from an asset's usage list to a canvas and select the nodes that use it. */
export function useAssetJump(
  engine: ReadyBoard | undefined,
  currentId: string | undefined,
  select: (id: string) => void,
) {
  const pending = useRef<Target | undefined>(undefined);
  const run = useCallback(() => {
    const target = pending.current;
    // A lingering engine from the previous canvas must not consume the jump.
    if (!target || !engine || engine.host.dataset.canvasId !== target.canvasId) return;
    pending.current = undefined;
    const ids = engine.board.nodes
      .list()
      .filter((node) =>
        Object.values(node.assetRefs ?? {}).some((ref) => ref?.assetId === target.assetId),
      )
      .map((node) => node.id);
    requestAnimationFrame(() => engine.commands.focusNodes(ids));
  }, [engine]);
  useEffect(run, [run]);
  return useCallback(
    (canvasId: string, assetId: string) => {
      pending.current = { canvasId, assetId };
      if (canvasId !== currentId) select(canvasId);
      else run();
    },
    [currentId, select, run],
  );
}
