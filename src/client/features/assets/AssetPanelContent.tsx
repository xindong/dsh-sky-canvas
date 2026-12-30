import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { beginOperation, notify } from "../canvases/feedback.ts";
import { pop } from "../canvases/motion.ts";
import { AssetFooter } from "./AssetFooter.tsx";
import { AssetGallery } from "./AssetGallery.tsx";
import { AssetToolbar, type Tab } from "./AssetToolbar.tsx";
import { type AssetItem, useAssetActions, useAssets } from "./queries.ts";
import { useAssetPanel } from "./state.ts";
export function AssetPanelContent({
  canvasId,
  beforePlace,
  afterPlace,
  onJump,
  onClose,
}: {
  canvasId?: string;
  beforePlace: () => Promise<void>;
  afterPlace: (ids: string[], frameId?: string) => Promise<void>;
  onJump: (canvasId: string, assetId: string) => void;
  onClose: () => void;
}) {
  const query = useAssets(true);
  const t = useT();
  const actions = useAssetActions();
  const [tab, setTab] = useState<Tab>("all");
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const last = useRef(-1);
  const items = query.data?.assets ?? [];
  const frameId = useAssetPanel((s) => (s.canvasId === canvasId ? s.frameId : undefined));
  const visible = useMemo(() => {
    const q = text.trim().toLowerCase();
    return items.filter(
      (a: AssetItem) =>
        (!frameId || a.kind === "image") &&
        (tab === "all" || (tab === "used") === (a.retained || a.uses.length > 0)) &&
        (!q || a.name.toLowerCase().includes(q)),
    );
  }, [items, tab, text, frameId]);
  const chosen = items.filter((a: AssetItem) => selected.includes(a.assetId));
  const inUse = chosen.some((a: AssetItem) => a.retained || a.uses.length > 0);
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
      if (!canvasId) throw new Error(t("assets.pickCanvas"));
      const release = beginOperation(
        t(chosen.length > 1 ? "import.titleMulti" : "import.titleSingle", { total: chosen.length }),
        t("import.settling"),
      );
      const placed: string[] = [];
      try {
        await beforePlace();
        try {
          for (const asset of chosen) placed.push(await actions.place(canvasId, asset.assetId));
        } finally {
          if (placed.length) await afterPlace(placed, frameId);
        }
        setSelected([]);
        onClose();
      } finally {
        release();
      }
    });
  const remove = () =>
    run(async () => {
      const result = await actions.remove(chosen.map((a: AssetItem) => a.assetId));
      setSelected([]);
      notify(t("assets.deleted", { count: result.deleted.length }));
    });
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: file drop supplements the accessible import button.
    <div
      className="sky:contents"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.stopPropagation();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        const files = Array.from(event.dataTransfer.files);
        if (!busy && files.length) void run(() => actions.upload(files));
      }}
    >
      <AssetToolbar
        count={items.length}
        usedCount={items.filter((asset) => asset.retained || asset.uses.length > 0).length}
        totalBytes={query.data?.totalBytes ?? 0}
        busy={busy}
        tab={tab}
        text={text}
        onTab={(tab) => {
          last.current = -1;
          setTab(tab);
        }}
        onText={(text) => {
          last.current = -1;
          setText(text);
        }}
        onImport={() => input.current?.click()}
        onClose={onClose}
      />
      <AssetGallery
        key={`${tab}:${text}`}
        assets={visible}
        selected={selected}
        error={query.error?.message}
        empty={items.length ? t("assets.noMatch") : t("assets.empty")}
        onPick={pick}
        onJump={(target, assetId) => {
          onClose();
          onJump(target, assetId);
        }}
      />
      <AnimatePresence>
        {dragging && !busy && (
          <motion.div
            {...pop(4)}
            className="sky:pointer-events-none sky:absolute sky:inset-x-3.5 sky:top-24 sky:bottom-3.5 sky:z-10 sky:grid sky:place-items-center sky:rounded-lg sky:border sky:border-dashed sky:border-primary sky:bg-surface/90"
          >
            {t("assets.import")}
          </motion.div>
        )}
      </AnimatePresence>
      <AssetFooter
        count={chosen.length}
        busy={busy}
        canPlace={Boolean(canvasId)}
        inUse={inUse}
        onClear={() => setSelected([])}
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
    </div>
  );
}
