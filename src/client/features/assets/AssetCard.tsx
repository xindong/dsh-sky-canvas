import { AudioLines, Box, File, FileText, Image, Video } from "lucide-react";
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
}: {
  asset: AssetItem;
  selected: boolean;
  onPick: (shift: boolean) => void;
}) {
  const Icon = icons[asset.kind] ?? File;
  return (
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
        <span className={used(asset) ? "sky:text-primary" : "sky:text-secondary"}>
          {used(asset) ? `${asset.uses.length} 处使用` : "未使用"}
        </span>
      </div>
    </button>
  );
}
