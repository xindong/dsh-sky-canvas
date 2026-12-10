import { SquarePlus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useT } from "../../i18n/index.ts";
import { pop } from "../canvases/motion.ts";
import { iconButton } from "./styles.ts";

export function AssetFooter({
  count,
  busy,
  canPlace,
  inUse,
  onPlace,
  onRemove,
}: {
  count: number;
  busy: boolean;
  canPlace: boolean;
  inUse: boolean;
  onPlace: () => void;
  onRemove: () => void;
}) {
  const t = useT();
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.footer
          {...pop(4)}
          className="sky:flex sky:items-center sky:gap-2 sky:h-11 sky:px-3 sky:border-t sky:border-border"
        >
          <span className="sky:flex-1 sky:text-xs sky:text-secondary">
            {t("assets.selected", { count })}
          </span>
          <button
            type="button"
            className={iconButton}
            disabled={busy || !canPlace}
            onClick={onPlace}
          >
            <SquarePlus size={13} />
            {t("assets.place")}
          </button>
          <button
            type="button"
            className={iconButton}
            disabled={busy || inUse}
            title={inUse ? t("assets.deleteBlocked") : t("assets.delete")}
            onClick={onRemove}
          >
            <Trash2 size={13} />
            {t("assets.delete")}
          </button>
        </motion.footer>
      )}
    </AnimatePresence>
  );
}
