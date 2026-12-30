import { AudioLines, Box, ChevronUp, File, FileText, Image, Video } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { AssetThumbnail } from "./AssetThumbnail.tsx";
import { assetRatio } from "./masonry.ts";
import type { AssetItem } from "./queries.ts";

const icons: Record<string, typeof File> = {
  image: Image,
  video: Video,
  model: Box,
  audio: AudioLines,
  markdown: FileText,
  html: FileText,
  "text-file": FileText,
};
const used = (asset: AssetItem) => asset.uses.reduce((sum, use) => sum + use.count, 0);
export function AssetCard({
  asset,
  selected,
  onPick,
  onJump,
}: {
  asset: AssetItem;
  selected: boolean;
  onPick: (shift: boolean) => void;
  onJump: (canvasId: string) => void;
}) {
  const Icon = icons[asset.kind] ?? File;
  const t = useT();
  return (
    <div
      data-sky-asset-card
      data-selected={selected || undefined}
      data-unused={(!asset.retained && !asset.uses.length) || undefined}
      className="sky:group sky:relative sky:rounded-md sky:border-[0.5px] sky:border-border sky:bg-surface sky:data-selected:border-primary/40"
    >
      <button
        type="button"
        data-asset={asset.assetId}
        aria-label={asset.name}
        aria-pressed={selected}
        title={asset.name}
        onClick={(event) => onPick(event.shiftKey)}
        style={{ aspectRatio: `1 / ${assetRatio(asset)}` }}
        className="sky:relative sky:block sky:w-full sky:cursor-pointer sky:overflow-hidden sky:rounded-[inherit] sky:border-0 sky:bg-muted sky:p-0 sky:group-data-unused:[&_canvas]:saturate-[.35] sky:group-data-unused:[&_canvas]:brightness-90 sky:aria-pressed:after:pointer-events-none sky:aria-pressed:after:absolute sky:aria-pressed:after:inset-0 sky:aria-pressed:after:bg-primary/10"
      >
        <AssetThumbnail key={asset.assetId} asset={asset} icon={Icon} />
      </button>
      {selected && (
        <motion.div
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.22 }}
          aria-hidden="true"
          className="sky:pointer-events-none sky:absolute sky:-inset-[3px] sky:z-2 sky:text-primary"
        >
          <i className="sky:absolute sky:top-0 sky:left-0 sky:size-3 sky:border-t-2 sky:border-l-2 sky:border-solid" />
          <i className="sky:absolute sky:top-0 sky:right-0 sky:size-3 sky:border-t-2 sky:border-r-2 sky:border-solid" />
          <i className="sky:absolute sky:bottom-0 sky:left-0 sky:size-3 sky:border-b-2 sky:border-l-2 sky:border-solid" />
          <i className="sky:absolute sky:bottom-0 sky:right-0 sky:size-3 sky:border-b-2 sky:border-r-2 sky:border-solid" />
        </motion.div>
      )}
      {asset.uses.length ? (
        <UsesBadge asset={asset} onJump={onJump} />
      ) : (
        <span className={`${badge} sky:border-dashed sky:bg-surface/75 sky:text-secondary`}>
          {asset.retained
            ? t("lang.code") === "en"
              ? "Workflow"
              : "创作流引用"
            : t("assets.tabUnused")}
        </span>
      )}
    </div>
  );
}
const badge =
  "sky:absolute sky:bottom-1.5 sky:left-1.5 sky:z-2 sky:inline-flex sky:h-5 sky:w-[86px] sky:max-w-[calc(100%-12px)] sky:items-center sky:justify-center sky:gap-1 sky:whitespace-nowrap sky:rounded-md sky:border-[0.5px] sky:border-border sky:bg-surface sky:px-1.5 sky:text-[11px] sky:font-medium";
function UsesBadge({ asset, onJump }: { asset: AssetItem; onJump: (canvasId: string) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [open]);
  return (
    <div ref={root} className="sky:contents">
      {open && (
        <div
          role="menu"
          className="sky:absolute sky:bottom-7 sky:left-1.5 sky:z-20 sky:max-h-60 sky:w-44 sky:overflow-y-auto sky:p-[3px] sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-lg"
        >
          {asset.uses.map((use) => (
            <button
              key={use.canvasId}
              type="button"
              role="menuitem"
              title={use.name}
              onClick={() => {
                setOpen(false);
                onJump(use.canvasId);
              }}
              className="sky:flex sky:w-full sky:items-center sky:gap-2 sky:h-[28px] sky:px-2 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-xs sky:text-foreground sky:cursor-pointer sky:hover:bg-muted"
            >
              <span className="sky:min-w-0 sky:flex-1 sky:truncate sky:text-left">{use.name}</span>
              <span className="sky:text-secondary">{use.count}</span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={`${badge} sky:cursor-pointer sky:text-foreground sky:before:size-[5px] sky:before:rounded-full sky:before:bg-primary sky:before:shadow-[0_0_6px_currentColor] sky:before:text-primary`}
      >
        <span className="sky:truncate sky:text-[11px]">
          {t("assets.usedIn", { count: used(asset) })}
        </span>
        <ChevronUp size={11} className={open ? "sky:rotate-180" : ""} />
      </button>
    </div>
  );
}
