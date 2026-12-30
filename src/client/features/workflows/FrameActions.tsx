import { useAssetPanel } from "../assets/state.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { btn, en, row } from "../generation/common.ts";
import { stepActions } from "./author.ts";
import { SaveTemplate } from "./SaveTemplate.tsx";

export function FrameActions({
  engine,
  frameId,
  canvasId,
}: {
  engine: ReadyBoard;
  frameId: string;
  canvasId: string;
}) {
  const { board } = engine;
  const english = en();
  return (
    <div className={row + " sky:my-3"}>
      {stepActions(engine, frameId).map((a) => (
        <button type="button" key={a.label} className={btn} onClick={a.run}>
          {a.label}
        </button>
      ))}
      <button
        type="button"
        className={btn}
        onClick={() => useAssetPanel.setState({ open: true, frameId, canvasId })}
      >
        {english ? "Add image" : "添加素材"}
      </button>
      <SaveTemplate engine={engine} frameId={frameId} canvasId={canvasId} />
      <button
        type="button"
        className={btn}
        onClick={() => {
          const ids = board.nodes.childrenOf(frameId).map((n) => n.id);
          board.transaction("Ungroup workflow", () => {
            board.nodes.reparent(ids, null);
            board.nodes.remove(frameId);
          });
          board.selection.set(ids);
        }}
      >
        {english ? "Ungroup" : "解组"}
      </button>
    </div>
  );
}
