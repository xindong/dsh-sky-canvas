import { useT } from "../../i18n/index.ts";
export function DropHint() {
  const t = useT();
  return (
    <div className="sky:pointer-events-none sky:absolute sky:inset-3 sky:z-10 sky:grid sky:place-items-center sky:rounded-lg sky:border-2 sky:border-dashed sky:border-primary sky:bg-primary/5 sky:text-sm sky:text-primary">
      {t("board.dropHint")}
    </div>
  );
}
