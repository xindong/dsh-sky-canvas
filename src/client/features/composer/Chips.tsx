import {
  AudioLines,
  Box,
  File,
  FileText,
  Image,
  ScrollText,
  Square,
  Type,
  Video,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { quick, size } from "../canvases/motion.ts";
import type { SelectedNode } from "../canvases/state.ts";
import { createPagePreviewRegistry } from "../previews/page.ts";
import type { Attached } from "./useComposer.ts";

const previewKeys = createPagePreviewRegistry().keys("page");

const ICONS: Record<string, typeof Image> = {
  audio: AudioLines,
  image: Image,
  video: Video,
  model: Box,
  text: Type,
  rect: Square,
  markdown: FileText,
  "text-file": FileText,
  html: FileText,
};
const TILE_SIZE = 32;
const TILE_GAP = 6;
const TILE_PADDING = 12;
const tileMotion = {
  initial: { opacity: 0, scale: 0.8 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.8 },
  transition: quick,
};
const remove =
  "sky:absolute sky:-top-1 sky:-right-1 sky:grid sky:size-3.5 sky:place-items-center sky:rounded-full sky:border-0 sky:bg-foreground sky:text-background sky:cursor-pointer sky:p-0";

/** Playbooks to follow first, then the selected nodes as small type tiles (Cindy's chip row). */
export function Chips({
  nodes,
  attached = [],
  onRemoveNode,
  onDetach,
}: {
  nodes: SelectedNode[];
  attached?: Attached[];
  onRemoveNode: (id: string) => void;
  onDetach?: (id: string) => void;
}) {
  const t = useT();
  const row = useRef<HTMLDivElement>(null);
  const playbooks = useRef<HTMLDivElement>(null);
  const [slots, setSlots] = useState(1);
  const hasChips = nodes.length > 0 || attached.length > 0;
  const hasPlaybooks = attached.length > 0;
  useEffect(() => {
    const container = row.current;
    if (!container || !hasChips) return;
    const group = hasPlaybooks ? playbooks.current : null;
    const measure = () => {
      const reserved = group ? group.offsetWidth + TILE_GAP : 0;
      setSlots(
        Math.max(
          1,
          Math.floor(
            (container.clientWidth - TILE_PADDING - reserved + TILE_GAP) / (TILE_SIZE + TILE_GAP),
          ),
        ),
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    if (group) observer.observe(group);
    measure();
    return () => observer.disconnect();
  }, [hasChips, hasPlaybooks]);
  const shown = nodes.slice(0, nodes.length > slots ? slots - 1 : slots);
  return (
    <div ref={row} className="sky:w-full">
      <motion.div
        className="sky:overflow-hidden"
        initial={false}
        animate={{ height: hasChips ? 38 : 0, opacity: hasChips ? 1 : 0 }}
        transition={size}
        inert={!hasChips}
      >
        <div className="sky:relative sky:flex sky:items-center sky:gap-1.5 sky:px-1.5 sky:pt-1.5">
          {hasPlaybooks && (
            <div ref={playbooks} className="sky:flex sky:gap-1">
              {attached.map((p) => (
                <span
                  key={p.id}
                  title={p.name}
                  className="sky:relative sky:flex sky:h-8 sky:max-w-40 sky:items-center sky:gap-1.5 sky:rounded-md sky:bg-muted sky:px-2 sky:text-xs sky:text-foreground"
                >
                  <ScrollText size={12} className="sky:shrink-0 sky:text-secondary" />
                  <span className="sky:truncate">{p.name}</span>
                  <button
                    type="button"
                    className={remove}
                    aria-label={t("composer.removePlaybook", { name: p.name })}
                    onClick={() => onDetach?.(p.id)}
                  >
                    <X size={9} strokeWidth={2.8} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((node) => {
              return (
                <motion.span
                  layout
                  {...tileMotion}
                  key={node.id}
                  data-sky-node-thumbnail
                  title={node.name}
                  className="sky:relative sky:block sky:size-8 sky:shrink-0 sky:rounded-md sky:bg-muted sky:text-secondary"
                >
                  <span className="sky:absolute sky:inset-0 sky:grid sky:place-items-center sky:overflow-hidden sky:rounded-[inherit] sky:ring-1 sky:ring-inset sky:ring-border">
                    <NodePreview key={node.assetId} node={node} />
                  </span>
                  <button
                    type="button"
                    className={`${remove} sky:bg-foreground/80 sky:hover:bg-foreground`}
                    aria-label={t("composer.removeNode")}
                    onClick={() => onRemoveNode(node.id)}
                  >
                    <X size={9} strokeWidth={2.8} />
                  </button>
                </motion.span>
              );
            })}
            {nodes.length > shown.length && (
              <motion.span
                key="overflow"
                layout
                {...tileMotion}
                title={t("composer.moreNodes", { count: nodes.length - shown.length })}
                className="sky:grid sky:size-8 sky:shrink-0 sky:place-items-center sky:rounded-md sky:bg-muted sky:text-xs sky:text-secondary"
              >
                +{nodes.length - shown.length}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

function NodePreview({ node }: { node: SelectedNode }) {
  const [attempt, setAttempt] = useState(0);
  const Icon = ICONS[node.type] ?? File;
  const base = node.assetId && `/sky-canvas/api/assets/${encodeURIComponent(node.assetId)}`;
  const keys = previewKeys[node.type] ?? [];
  const key = keys[attempt];
  const src =
    base &&
    (key
      ? `${base}/preview?${new URLSearchParams({ key, page: "1" })}`
      : node.type === "image" && attempt === keys.length
        ? `${base}/content`
        : undefined);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        className="sky:absolute sky:inset-0 sky:block sky:size-full sky:object-cover"
        onError={() => setAttempt((value) => value + 1)}
      />
    );
  }
  if (node.text?.trim()) {
    return (
      <span
        aria-hidden="true"
        className="sky:line-clamp-3 sky:break-all sky:px-0.5 sky:text-[7px] sky:leading-[8px]"
      >
        {node.text}
      </span>
    );
  }
  return <Icon aria-hidden="true" size={14} strokeWidth={1.7} />;
}
