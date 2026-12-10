import { SquarePlus, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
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
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.footer
          {...pop(4)}
          className="sky:flex sky:items-center sky:gap-2 sky:h-11 sky:px-3 sky:border-t sky:border-border"
        >
          <span className="sky:flex-1 sky:text-xs sky:text-secondary">已选 {count} 个</span>
          <button
            type="button"
            className={iconButton}
            disabled={busy || !canPlace}
            onClick={onPlace}
          >
            <SquarePlus size={13} />
            放入画布
          </button>
          <button
            type="button"
            className={iconButton}
            disabled={busy || inUse}
            title={inUse ? "使用中的素材不能删除" : "删除"}
            onClick={onRemove}
          >
            <Trash2 size={13} />
            删除
          </button>
        </motion.footer>
      )}
    </AnimatePresence>
  );
}
