import { Download, SlidersHorizontal } from "lucide-react";
import { motion } from "motion/react";
import type { PixiBoard } from "pixiboardjs";
import { useEffect, useLayoutEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { useT } from "../../../i18n/index.ts";
import { downloadAsset } from "../../assets/download.ts";
import { forwardWheel } from "../../canvases/board/wheel.ts";
import { quick } from "../../canvases/motion.ts";
import { placeAbove } from "../../canvases/placeAbove.ts";
import { en } from "../../generation/common.ts";
import { useGenerationEdit } from "../../generation/edit-state.ts";
import { isPagedNode } from "../cards/mediaRenderer.ts";
import { actionButton } from "./action-style.ts";
import type { InlinePlayback } from "./InlinePlayback.ts";
import {
  canPlayNode,
  effectiveMediaKind,
  mediaNode,
  type PlaybackService,
  primaryAsset,
} from "./media-utils.ts";
import { Pager } from "./Pager.tsx";
import { PlaybackActions } from "./PlaybackActions.tsx";
import { outputCoverPosition, pagePosition, setNodePage, switchNodeCover } from "./pagination.ts";

export function MediaActions({
  board,
  playback,
  host,
  service,
  isBusy,
}: {
  board: PixiBoard;
  playback: InlinePlayback;
  host: HTMLElement;
  service: PlaybackService;
  isBusy?: (nodeId: string) => boolean;
}) {
  const t = useT();
  const english = en();
  const ref = useRef<HTMLDivElement>(null);
  const [, render] = useReducer((value: number) => value + 1, 0);
  const state = useSyncExternalStore(playback.subscribe, playback.getState);
  const editingId = useGenerationEdit((s) => s.editingId);
  const selected = board.selection.get();
  const node = selected.length === 1 ? mediaNode(board, selected[0]) : undefined;
  useLayoutEffect(() => placeAbove(ref.current, board, node, host));
  useEffect(() => {
    const update = () => {
      const ids = board.selection.get();
      playback.syncSelection(ids.length === 1 ? board.nodes.get(ids[0]) : undefined);
      playback.position();
      render();
    };
    const layout = () => {
      playback.position();
      render();
    };
    const off = [
      board.on("selection:change", update),
      board.on("change", update),
      board.on("viewport:change", layout),
    ];
    const observer = new ResizeObserver(layout);
    observer.observe(host);
    update();
    return () => {
      for (const dispose of off) dispose();
      observer.disconnect();
      playback.stop();
    };
  }, [board, playback, host]);
  const kind = node ? effectiveMediaKind(node) : undefined;
  const status = String(node?.props.status ?? "");
  const busy =
    Boolean(node && isBusy?.(node.id)) ||
    (node?.type === "processing" && ["running", "submitting"].includes(status));
  const canModify = Boolean(
    node && node.type === "processing" && !node.parentId && kind && status !== "retry",
  );
  if (!node || (!kind && !canModify)) return null;
  const assetId = primaryAsset(node),
    info = assetId ? service.knownInfo(assetId) : undefined;
  const cover = outputCoverPosition(node);
  const { page, count } = pagePosition(
    node.props.page,
    isPagedNode(node) ? (node.props.pageCount ?? info?.pageCount) : 1,
  );
  const mine = state.nodeId === node.id,
    playable = !busy && canPlayNode(node);
  const duration = mine ? state.duration : Number(node.props.duration ?? info?.duration ?? 0);
  const current = mine ? state.current : Number(node.props.playbackTime ?? 0);
  const downloadName = assetId
    ? ((node.props.outputMeta as Record<string, { name?: string }> | undefined)?.[assetId]?.name ??
      String(node.props.name ?? node.name ?? ""))
    : "";
  return (
    <motion.div
      ref={ref}
      data-selection-actions
      aria-label={t("media.actions")}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={quick}
      className="sky:absolute sky:z-12 sky:flex sky:items-center sky:gap-px sky:h-7 sky:px-[2px] sky:-translate-x-1/2 sky:text-secondary sky:bg-surface/90 sky:backdrop-blur-xl sky:border-[0.5px] sky:border-border sky:rounded-[7px] sky:shadow-sm sky:pointer-events-auto"
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => forwardWheel(host)(event.nativeEvent)}
    >
      {canModify && (
        <button
          type="button"
          data-edit-generation
          aria-pressed={editingId === node.id}
          disabled={busy}
          title={
            busy
              ? english
                ? "Running, cannot edit"
                : "运行中，暂不可修改"
              : english
                ? "Edit generation parameters"
                : "修改参数并重新生成"
          }
          className={`${actionButton} sky:w-auto sky:gap-[5px] sky:pl-[6px] sky:pr-2 sky:text-xs sky:font-medium sky:whitespace-nowrap ${editingId === node.id ? "sky:bg-muted sky:text-foreground" : ""}`}
          onClick={() => useGenerationEdit.getState().toggle(node.id)}
        >
          <SlidersHorizontal size={13} />
          {english ? "Edit" : "修改"}
        </button>
      )}
      {kind && (
        <button
          type="button"
          className={`${actionButton} sky:w-auto sky:gap-[5px] sky:pl-[6px] sky:pr-2 sky:text-xs sky:font-medium sky:whitespace-nowrap`}
          title={t("media.downloadTitle")}
          aria-label={t("media.download")}
          disabled={!assetId}
          onClick={() => assetId && downloadAsset(assetId, downloadName || undefined)}
        >
          <Download size={13} />
          {t("media.download")}
        </button>
      )}
      {cover.total > 1 && !busy && (
        <Pager
          cover
          label={english ? "Switch primary result" : "切换主结果"}
          prev={english ? "Previous result" : "上一张结果"}
          next={english ? "Next result" : "下一张结果"}
          page={cover.index + 1}
          count={cover.total}
          onStep={(nextPage) => switchNodeCover(board, node.id, nextPage - 1)}
        />
      )}
      {count > 1 && (
        <Pager
          label={t("media.pages")}
          prev={t("pb.prev")}
          next={t("pb.next")}
          page={page}
          count={count}
          onStep={(nextPage) => setNodePage(board, node.id, nextPage, count)}
        />
      )}
      {playable && (
        <PlaybackActions
          playback={playback}
          nodeId={node.id}
          loading={mine && state.loading}
          playing={mine && state.playing}
          current={current}
          duration={duration}
        />
      )}
    </motion.div>
  );
}
