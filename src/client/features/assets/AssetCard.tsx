import { AudioLines, Box, File, FileText, Image, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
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
  const box = useRef<HTMLDivElement>(null);
  return (
    <div className="sky:relative sky:flex sky:flex-col" ref={box}>
      <button
        type="button"
        data-asset={asset.assetId}
        aria-pressed={selected}
        title={asset.name}
        onClick={(event) => onPick(event.shiftKey)}
        className="sky:group sky:relative sky:flex sky:flex-col sky:overflow-hidden sky:p-0 sky:text-left sky:rounded-md sky:border sky:border-border sky:bg-muted sky:cursor-pointer sky:transition-colors sky:duration-160 sky:aria-pressed:border-primary sky:aria-pressed:outline sky:aria-pressed:outline-2 sky:aria-pressed:outline-primary"
      >
        <div className="sky:grid sky:aspect-square sky:place-items-center sky:text-secondary">
          {asset.kind === "image" ? (
            <img
              src={`/sky-canvas/api/assets/${encodeURIComponent(asset.assetId)}/content`}
              alt={asset.name}
              loading="lazy"
              className="sky:size-full sky:object-contain"
            />
          ) : (
            <Icon size={28} strokeWidth={1.5} />
          )}
        </div>
        <div className="sky:flex sky:items-center sky:gap-1.5 sky:px-2 sky:py-1.5 sky:text-[11px]">
          <span className="sky:min-w-0 sky:flex-1 sky:truncate sky:text-foreground">
            {asset.name}
          </span>
          <span className="sky:text-secondary">
            {used(asset) ? "\u00a0".repeat(10) : t("assets.tabUnused")}
          </span>
        </div>
      </button>
      {used(asset) > 0 && <UsesBadge asset={asset} onJump={onJump} />}
    </div>
  );
}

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
    <div ref={root} className="sky:absolute sky:bottom-1 sky:right-1.5 sky:text-[11px]">
      {open && (
        <div
          role="menu"
          className="sky:absolute sky:bottom-full sky:right-0 sky:mb-1 sky:max-h-60 sky:w-44 sky:overflow-y-auto sky:p-[3px] sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-lg"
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
        className="sky:border-0 sky:bg-transparent sky:p-0 sky:text-primary sky:cursor-pointer sky:hover:underline"
      >
        {t("assets.usedIn", { count: asset.uses.length })}
      </button>
    </div>
  );
}
