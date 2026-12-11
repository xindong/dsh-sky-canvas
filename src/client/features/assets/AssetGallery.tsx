import { useEffect, useMemo, useRef, useState } from "react";
import { AssetCard } from "./AssetCard.tsx";
import { assetRatio, layoutAssets } from "./masonry.ts";
import type { AssetItem } from "./queries.ts";
export function AssetGallery({
  assets,
  selected,
  error,
  empty,
  onPick,
  onJump,
}: {
  assets: AssetItem[];
  selected: string[];
  error?: string;
  empty: string;
  onPick: (index: number, id: string, shift: boolean) => void;
  onJump: (canvasId: string, assetId: string) => void;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scrollBand, setScrollBand] = useState(0);
  useEffect(() => {
    const element = body.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    const observer = new ResizeObserver(measure);
    measure();
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const columns = Math.max(2, Math.min(6, Math.floor((size.width - 22) / 176)));
  const layout = useMemo(() => {
    const width = Math.max(1, (size.width - 28 - (columns - 1) * 6) / columns);
    return layoutAssets(assets, columns).map(({ id, cards }) => {
      let top = 0;
      const positioned = cards.map((card) => {
        const height = Math.round((width - 2) * assetRatio(card.asset)) + 2;
        const box = { ...card, top, height };
        top += height + 6;
        return box;
      });
      return { id, cards: positioned, height: Math.max(0, top - 6) };
    });
  }, [assets, columns, size.width]);
  const start = Math.max(0, scrollBand - 320);
  const end = scrollBand + size.height + 448;
  const picked = useMemo(() => new Set(selected), [selected]);
  return (
    <div
      ref={body}
      onScroll={(event) => setScrollBand(Math.floor(event.currentTarget.scrollTop / 128) * 128)}
      className={`sky:flex-1 sky:min-h-0 sky:overflow-y-auto sky:px-3.5 sky:pt-1 ${selected.length ? "sky:pb-16" : "sky:pb-3.5"}`}
    >
      {error ? (
        <p role="alert" className="sky:text-xs">
          {error}
        </p>
      ) : assets.length === 0 ? (
        <p className="sky:m-0 sky:grid sky:h-full sky:min-h-[200px] sky:place-items-center sky:text-center sky:text-[13px] sky:text-secondary">
          {empty}
        </p>
      ) : size.width > 28 ? (
        <div data-sky-asset-masonry className="sky:flex sky:items-start sky:gap-1.5">
          {layout.map(({ id, cards, height }) => (
            <div key={id} style={{ height }} className="sky:relative sky:min-w-0 sky:flex-1">
              {cards
                .filter((card) => card.top + card.height >= start && card.top <= end)
                .map(({ asset, index, top }) => (
                  <div key={asset.assetId} style={{ top }} className="sky:absolute sky:inset-x-0">
                    <AssetCard
                      asset={asset}
                      selected={picked.has(asset.assetId)}
                      onPick={(shift) => onPick(index, asset.assetId, shift)}
                      onJump={(target) => onJump(target, asset.assetId)}
                    />
                  </div>
                ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
