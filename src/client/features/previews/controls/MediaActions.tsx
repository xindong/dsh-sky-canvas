import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { PixiBoard } from "pixiboardjs";
import { useEffect, useLayoutEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { useT } from "../../../i18n/index.ts";
import { notify } from "../../canvases/feedback.ts";
import { isPagedNode } from "../cards/mediaRenderer.ts";
import { actionButton } from "./action-style.ts";
import type { InlinePlayback } from "./InlinePlayback.ts";
import { canPlay, isMedia, mediaNode, type PlaybackService, primaryAsset } from "./media-utils.ts";
import { PlaybackActions } from "./PlaybackActions.tsx";
import { pagePosition, setNodePage } from "./pagination.ts";

export function MediaActions({
  board,
  playback,
  host,
  service,
}: {
  board: PixiBoard;
  playback: InlinePlayback;
  host: HTMLElement;
  service: PlaybackService;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [, render] = useReducer((value: number) => value + 1, 0);
  const state = useSyncExternalStore(playback.subscribe, playback.getState);
  const reduceMotion = useReducedMotion();
  const selected = board.selection.get();
  const node = selected.length === 1 ? mediaNode(board, selected[0]) : undefined;
  const place = () => {
    const element = ref.current;
    if (!element || !node) return;
    const start = board.viewport.toScreen({ x: node.x, y: node.y });
    const scale = board.viewport.get().scale,
      size = element.getBoundingClientRect();
    const bounds = host.getBoundingClientRect(),
      parent = element.offsetParent?.getBoundingClientRect();
    const left = Math.max(
      size.width / 2 + 12,
      Math.min(host.clientWidth - size.width / 2 - 12, start.x + (node.width * scale) / 2),
    );
    const below = start.y + node.height * scale + 6,
      above = start.y - size.height - 8;
    const top = below + size.height <= host.clientHeight - 12 ? below : Math.max(12, above);
    element.style.left = `${left + bounds.left - (parent?.left ?? 0)}px`;
    element.style.top = `${top + bounds.top - (parent?.top ?? 0)}px`;
  };
  useLayoutEffect(place);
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
  if (!node || !isMedia(node.type)) return null;
  const assetId = primaryAsset(node),
    info = assetId ? service.knownInfo(assetId) : undefined;
  const { page, count } = pagePosition(
    node.props.page,
    isPagedNode(node) ? (node.props.pageCount ?? info?.pageCount) : 1,
  );
  const mine = state.nodeId === node.id,
    playable = canPlay(node.type);
  const duration = mine ? state.duration : Number(node.props.duration ?? info?.duration ?? 0);
  const current = mine ? state.current : Number(node.props.playbackTime ?? 0);
  const download = async () => {
    if (!assetId) return;
    const anchor = document.createElement("a");
    anchor.href = await service.originalUrl(assetId);
    anchor.download = String(node.props.name ?? node.name ?? assetId);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };
  return (
    <motion.div
      ref={ref}
      data-selection-actions
      aria-label={t("media.actions")}
      initial={reduceMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.2, 0, 0, 1] }}
      className="sky:absolute sky:z-12 sky:flex sky:items-center sky:gap-px sky:h-7 sky:px-[2px] sky:-translate-x-1/2 sky:text-secondary sky:bg-surface/90 sky:backdrop-blur-xl sky:border-[0.5px] sky:border-border sky:rounded-[7px] sky:shadow-sm sky:pointer-events-auto"
      onPointerDown={(event) => event.stopPropagation()}
      onWheel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        host.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            clientX: event.clientX,
            clientY: event.clientY,
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            deltaMode: event.deltaMode,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
          }),
        );
      }}
    >
      <button
        type="button"
        className={`${actionButton} sky:w-auto sky:gap-[5px] sky:pl-[6px] sky:pr-2 sky:text-xs sky:font-medium sky:whitespace-nowrap`}
        title={t("media.downloadTitle")}
        aria-label={t("media.download")}
        disabled={!assetId}
        onClick={() =>
          void download().catch((error) =>
            notify(t("media.downloadFailed", { error: String(error) }), true),
          )
        }
      >
        <Download size={13} />
        {t("media.download")}
      </button>
      {count > 1 && (
        <fieldset
          aria-label={t("media.pages")}
          className="sky:flex sky:items-center sky:gap-px sky:pl-[2px] sky:ml-[2px] sky:border-0 sky:border-l sky:border-solid sky:border-border sky:m-0 sky:py-0 sky:pr-0"
        >
          <button
            type="button"
            className={actionButton}
            title={t("pb.prev")}
            aria-label={t("pb.prev")}
            disabled={page <= 1}
            onClick={() => setNodePage(board, node.id, page - 1, count)}
          >
            <ChevronLeft size={14} />
          </button>
          <span className="sky:min-w-10 sky:text-center sky:text-secondary sky:text-xs sky:tabular-nums sky:whitespace-nowrap">
            {page} / {count}
          </span>
          <button
            type="button"
            className={actionButton}
            title={t("pb.next")}
            aria-label={t("pb.next")}
            disabled={page >= count}
            onClick={() => setNodePage(board, node.id, page + 1, count)}
          >
            <ChevronRight size={14} />
          </button>
        </fieldset>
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
