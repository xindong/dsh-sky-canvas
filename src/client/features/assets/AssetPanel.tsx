import { AnimatePresence, motion } from "motion/react";
import { useT } from "../../i18n/index.ts";
import { pop, quick } from "../canvases/motion.ts";
import { AssetPanelContent } from "./AssetPanelContent.tsx";
import { useAssetPanel } from "./state.ts";
export function AssetPanel({
  canvasId,
  beforePlace,
  afterPlace,
  onJump,
}: {
  canvasId?: string;
  beforePlace: () => Promise<void>;
  afterPlace: (ids: string[], frameId?: string) => Promise<void>;
  onJump: (canvasId: string, assetId: string) => void;
}) {
  const open = useAssetPanel((state) => state.open);
  const t = useT();
  const close = () => useAssetPanel.getState().setOpen(false);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="assets"
          role="dialog"
          aria-modal="true"
          aria-label={t("assets.title")}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: quick }}
          exit={{ opacity: 0, transition: quick }}
          className="sky:absolute sky:inset-0 sky:z-50 sky:grid sky:grid-cols-[minmax(0,1fr)] sky:grid-rows-[minmax(0,1fr)] sky:place-items-center sky:bg-platform/55 sky:pr-[var(--chat-width)]"
          onPointerDown={(event) => event.target === event.currentTarget && close()}
        >
          <motion.div
            {...pop(6)}
            className="sky:flex sky:flex-col sky:relative sky:@container sky:overflow-hidden sky:w-[min(880px,calc(100%-32px))] sky:h-[min(600px,calc(100%-48px))] sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface sky:shadow-lg"
          >
            <AssetPanelContent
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
