import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { notify } from "../canvases/feedback.ts";
import { pop, quick } from "../canvases/motion.ts";
import { AssetCard } from "./AssetCard.tsx";
import { AssetFooter } from "./AssetFooter.tsx";
import { AssetToolbar, type Tab } from "./AssetToolbar.tsx";
import { type AssetItem, useAssetActions, useAssets } from "./queries.ts";
import { useAssetPanel } from "./state.ts";

export function AssetPanel({
  canvasId,
  beforePlace,
  afterPlace,
  onJump,
}: {
  canvasId?: string;
  beforePlace: () => Promise<void>;
  afterPlace: () => Promise<void>;
  onJump: (canvasId: string, assetId: string) => void;
}) {
  const open = useAssetPanel((state) => state.open);
  const close = () => useAssetPanel.getState().setOpen(false);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="assets"
          role="dialog"
          aria-modal="true"
          aria-label="素材"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: quick }}
          exit={{ opacity: 0, transition: quick }}
          className="sky:absolute sky:inset-0 sky:z-50 sky:grid sky:place-items-center sky:bg-platform/55"
          onPointerDown={(event) => event.target === event.currentTarget && close()}
        >
          <motion.div
            {...pop(6)}
            className="sky:flex sky:flex-col sky:w-[min(760px,calc(100%-32px))] sky:h-[min(620px,calc(100%-48px))] sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-lg"
          >
            <Panel
              canvasId={canvasId}
              beforePlace={beforePlace}
              afterPlace={afterPlace}
              onJump={onJump}
              onClose={close}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
function Panel({
  canvasId,
  beforePlace,
  afterPlace,
  onJump,
  onClose,
}: {
  canvasId?: string;
  beforePlace: () => Promise<void>;
  afterPlace: () => Promise<void>;
  onJump: (canvasId: string, assetId: string) => void;
  onClose: () => void;
}) {
  const query = useAssets(true);
  const actions = useAssetActions();
  const [tab, setTab] = useState<Tab>("all");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const last = useRef(-1);
  const items = query.data?.assets ?? [];
  const visible = useMemo(() => {
    const q = text.trim().toLowerCase();
    return items.filter(
      (a: AssetItem) =>
        (tab === "all" || (tab === "used") === a.uses.length > 0) &&
        (!q || a.name.toLowerCase().includes(q)),
    );
  }, [items, tab, text]);
  const chosen = items.filter((a: AssetItem) => selected.includes(a.assetId));
  const inUse = chosen.some((a: AssetItem) => a.uses.length > 0);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (selected.length) setSelected([]);
      else onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [selected.length, onClose]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } catch (cause) {
      notify((cause as Error).message, true);
    } finally {
      setBusy(false);
    }
  };
  const pick = (index: number, id: string, shift: boolean) => {
    setSelected((prev) => {
      if (shift && last.current >= 0) {
        const [from, to] = [last.current, index].sort((a, b) => a - b);
        return [
          ...new Set([...prev, ...visible.slice(from, to + 1).map((a: AssetItem) => a.assetId)]),
        ];
      }
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
    last.current = index;
  };
  const place = () =>
    run(async () => {
      if (!canvasId) throw new Error("请先新建画布");
      await beforePlace();
      for (const asset of chosen) await actions.place(canvasId, asset.assetId);
      await afterPlace();
      setSelected([]);
      onClose();
    });
  const remove = () =>
    run(async () => {
      const result = await actions.remove(chosen.map((a: AssetItem) => a.assetId));
      setSelected([]);
      notify(`已删除 ${result.deleted.length} 个素材`);
    });
  return (
    <>
      <AssetToolbar
        count={items.length}
        totalBytes={query.data?.totalBytes ?? 0}
        busy={busy}
        tab={tab}
        text={text}
        onTab={setTab}
        onText={setText}
        onImport={() => input.current?.click()}
        onClose={onClose}
      />
      <div className="sky:flex-1 sky:min-h-0 sky:overflow-y-auto sky:px-3 sky:pb-3">
        {query.error ? (
          <p role="alert" className="sky:text-xs">
            {query.error.message}
          </p>
        ) : visible.length === 0 ? (
          <p className="sky:py-16 sky:text-center sky:text-xs sky:text-secondary">
            {items.length ? "没有匹配的素材" : "还没有素材，点右上角导入"}
          </p>
        ) : (
          <div className="sky:grid sky:gap-1.5 sky:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
            {visible.map((asset: AssetItem, index: number) => (
              <AssetCard
                key={asset.assetId}
                asset={asset}
                selected={selected.includes(asset.assetId)}
                onPick={(shift) => pick(index, asset.assetId, shift)}
                onJump={(target) => {
                  onClose();
                  onJump(target, asset.assetId);
                }}
              />
            ))}
          </div>
        )}
      </div>
      <AssetFooter
        count={chosen.length}
        busy={busy}
        canPlace={Boolean(canvasId)}
        inUse={inUse}
        onPlace={() => void place()}
        onRemove={() => void remove()}
      />
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length) void run(() => actions.upload(files));
        }}
      />
    </>
  );
}
