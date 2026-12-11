// Layout proportions and shortest-column placement follow Cindy sky-canvas (MIT).
import type { AssetItem } from "./queries.ts";

export function assetRatio(asset: AssetItem) {
  if (asset.width && asset.height) return Math.min(2.5, Math.max(0.4, asset.height / asset.width));
  if (asset.kind === "audio") return 7 / 16;
  if (
    ["markdown", "html", "text-file"].includes(asset.kind) ||
    asset.mime === "application/pdf" ||
    /\.pdf$/i.test(asset.name)
  )
    return Math.SQRT2;
  return 1;
}

export function layoutAssets(assets: AssetItem[], count: number) {
  const columns = Array.from({ length: count }, (_, id) => ({
    id,
    cards: [] as { asset: AssetItem; index: number }[],
  }));
  const heights = columns.map(() => 0);
  assets.forEach((asset, index) => {
    const shortest = heights.indexOf(Math.min(...heights));
    columns[shortest].cards.push({ asset, index });
    heights[shortest] += assetRatio(asset) + 0.04;
  });
  return columns;
}
