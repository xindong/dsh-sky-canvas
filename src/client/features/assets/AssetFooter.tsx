import { SquarePlus, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { useT } from "../../i18n/index.ts";
import { pop } from "../canvases/motion.ts";
import { assetButton, dangerAssetButton, iconButton, primaryAssetButton } from "./styles.ts";

export function AssetFooter({
  count,
  busy,
  canPlace,
  inUse,
  onClear,
  onPlace,
  onRemove,
}: {
  count: number;
  busy: boolean;
  canPlace: boolean;
  inUse: boolean;
  onClear: () => void;
  onPlace: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  const [confirmCount, setConfirmCount] = useState<number>();
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.footer
          {...pop(4)}
          className="sky:absolute sky:bottom-4 sky:left-1/2 sky:z-10 sky:flex sky:max-w-[calc(100%-24px)] sky:-translate-x-1/2 sky:items-center sky:gap-1 sky:whitespace-nowrap sky:rounded-lg sky:border sky:border-border sky:bg-surface/95 sky:p-1 sky:pl-2 sky:shadow-lg sky:backdrop-blur-xl"
        >
          <i
            aria-hidden="true"
            className="sky:absolute sky:inset-y-1 sky:left-0 sky:w-[3px] sky:rounded-full sky:bg-primary sky:text-primary sky:shadow-[0_0_8px_currentColor]"
          />
          <span className="sky:pl-1 sky:text-xs sky:text-secondary">
            {t("assets.selected", { count })}
          </span>
          <button
            type="button"
            aria-label={t("assets.clearSelection")}
            title={t("assets.clearSelection")}
            onClick={() => {
              setConfirmCount(undefined);
              onClear();
            }}
            className={`${assetButton} sky:h-auto sky:size-6 sky:justify-center sky:bg-transparent sky:p-0 sky:text-secondary sky:hover:bg-muted`}
          >
            <X size={12} />
          </button>
          <span className="sky:mx-1 sky:h-4 sky:w-px sky:bg-border" />
          <button
            type="button"
            className={primaryAssetButton}
            disabled={busy || !canPlace}
            onClick={onPlace}
          >
            <SquarePlus size={13} />
            {t("assets.place")}
          </button>
          <button
            type="button"
            className={dangerAssetButton}
            disabled={busy || inUse}
            title={inUse ? t("assets.deleteBlocked") : t("assets.delete")}
            onClick={() => setConfirmCount(count)}
          >
            <Trash2 size={13} />
            {t("assets.delete")}
          </button>
          <AnimatePresence>
            {confirmCount === count && !busy && !inUse && (
              <motion.div
                {...pop(4)}
                role="group"
                aria-label={t("assets.deleteConfirm", { count })}
                className="sky:absolute sky:right-0 sky:bottom-[calc(100%+6px)] sky:w-[min(288px,100%)] sky:rounded-lg sky:border sky:border-border sky:bg-surface sky:p-2.5 sky:shadow-lg"
              >
                <p className="sky:m-0 sky:whitespace-normal sky:text-xs sky:font-medium">
                  {t("assets.deleteConfirm", { count })}
                </p>
                <div className="sky:mt-2 sky:flex sky:justify-end sky:gap-1">
                  <button
                    type="button"
                    className={iconButton}
                    onClick={() => setConfirmCount(undefined)}
                  >
                    {t("assets.cancelDelete")}
                  </button>
                  <button
                    type="button"
                    className={`${assetButton} sky:px-2.5 sky:bg-danger sky:text-primary-foreground sky:hover:opacity-90`}
                    onClick={() => {
                      setConfirmCount(undefined);
                      onRemove();
                    }}
                  >
                    {t("assets.delete")}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.footer>
      )}
    </AnimatePresence>
  );
}
