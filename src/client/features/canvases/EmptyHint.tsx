import { ImagePlus } from "lucide-react";
import type { PixiBoard } from "pixiboardjs";
import { useEffect, useState } from "react";
import { useT } from "../../i18n/index.ts";

export function EmptyHint({ board }: { board: PixiBoard }) {
  const t = useT();
  const [empty, setEmpty] = useState(() => board.nodes.list().length === 0);
  useEffect(() => {
    const update = () => setEmpty(board.nodes.list().length === 0);
    const off = board.on("change", update);
    update();
    return off;
  }, [board]);
  if (!empty) return null;
  return (
    <div className="sky:pointer-events-none sky:absolute sky:top-[42%] sky:left-1/2 sky:z-5 sky:flex sky:w-[min(360px,calc(100%-48px))] sky:-translate-1/2 sky:select-none sky:flex-col sky:items-center sky:gap-1.5 sky:text-center sky:text-tertiary">
      <ImagePlus size={22} strokeWidth={1.6} aria-hidden />
      <div className="sky:mt-1 sky:text-sm sky:font-medium sky:text-secondary">
        {t("empty.title")}
      </div>
      <div className="sky:text-xs sky:leading-[1.6]">
        {t("empty.subLine1")}
        <br />
        {t("empty.subLine2")}
      </div>
    </div>
  );
}
