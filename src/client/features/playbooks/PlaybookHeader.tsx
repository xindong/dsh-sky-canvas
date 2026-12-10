import { Plus, RefreshCw, ScrollText, Upload, X } from "lucide-react";
import { useT } from "../../i18n/index.ts";

const head =
  "sky:flex sky:items-center sky:gap-1.5 sky:h-7 sky:px-2.5 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-xs sky:text-foreground sky:cursor-pointer sky:hover:bg-muted sky:disabled:opacity-40";
export function PlaybookHeader({
  mine,
  official,
  cloud,
  busy,
  onNew,
  onImport,
  onRefresh,
  onClose,
}: {
  mine: number;
  official: number;
  cloud: boolean;
  busy: boolean;
  onNew: () => void;
  onImport: () => void;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <header className="sky:flex sky:items-center sky:gap-1 sky:h-11 sky:px-3 sky:border-b sky:border-border">
      <ScrollText size={14} />
      <span className="sky:text-[13px] sky:font-medium">{t("pb.title")}</span>
      <span className="sky:mr-auto sky:pl-2 sky:text-xs sky:text-secondary">
        {t("pb.counts", { mine, official })}
        {cloud ? t("pb.cloud") : t("pb.builtin")}
      </span>
      <button type="button" className={head} disabled={busy} onClick={onNew}>
        <Plus size={13} />
        {t("pb.new")}
      </button>
      <button type="button" className={head} disabled={busy} onClick={onImport}>
        <Upload size={13} />
        {t("pb.import")}
      </button>
      <button
        type="button"
        className={head}
        disabled={busy}
        title={t("pb.refreshTitle")}
        onClick={onRefresh}
      >
        <RefreshCw size={13} />
        {t("pb.refresh")}
      </button>
      <button
        type="button"
        aria-label={t("common.close")}
        title={t("common.close")}
        className={`${head} sky:w-7 sky:justify-center sky:p-0`}
        onClick={onClose}
      >
        <X size={15} />
      </button>
    </header>
  );
}
