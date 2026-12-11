import { Copy, Download, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import type { PlaybookRecord } from "../../../shared/playbooks/types.ts";
import { useT } from "../../i18n/index.ts";

const act =
  "sky:flex sky:items-center sky:gap-1.5 sky:h-7 sky:px-2.5 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-xs sky:text-foreground sky:cursor-pointer sky:hover:bg-muted";
export function PlaybookDetail({
  item,
  onApply,
  onEdit,
  onCopy,
  onExport,
  onDelete,
}: {
  item: PlaybookRecord;
  onApply?: () => void;
  onEdit: () => void;
  onCopy: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const mine = item.source === "mine";
  return (
    <div className="sky:flex sky:min-h-0 sky:flex-1 sky:flex-col">
      <div className="sky:flex sky:flex-wrap sky:items-center sky:gap-1 sky:px-4 sky:pt-3">
        <h3 className="sky:m-0 sky:mr-auto sky:min-w-0 sky:truncate sky:text-sm sky:font-medium">
          {item.name}
        </h3>
        <button
          type="button"
          className={`${act} sky:disabled:opacity-40`}
          onClick={onApply}
          disabled={!onApply}
        >
          {t("composer.playbookApply")}
        </button>
        {mine && (
          <button type="button" className={act} onClick={onEdit}>
            <Pencil size={13} />
            {t("pb.edit")}
          </button>
        )}
        <button type="button" className={act} onClick={onCopy} title={t("pb.copyTitle")}>
          <Copy size={13} />
          {t("pb.copy")}
        </button>
        <button type="button" className={act} onClick={onExport}>
          <Download size={13} />
          {t("pb.export")}
        </button>
        {mine && (
          <button
            type="button"
            className={`${act} ${confirm ? "sky:text-danger" : ""}`}
            onClick={() => (confirm ? onDelete() : setConfirm(true))}
            onBlur={() => setConfirm(false)}
          >
            <Trash2 size={13} />
            {confirm ? t("pb.deleteConfirm") : t("pb.delete")}
          </button>
        )}
      </div>
      <div className="sky:flex sky:flex-col sky:gap-2 sky:overflow-y-auto sky:p-4 sky:text-xs">
        {item.description && <p className="sky:m-0 sky:text-secondary">{item.description}</p>}
        {item.whenToUse && (
          <p className="sky:m-0">
            <b>{t("pb.whenToUse")}</b>
            {item.whenToUse}
          </p>
        )}
        {item.keywords.length > 0 && (
          <p className="sky:m-0 sky:text-secondary">
            {t("pb.keywords", { list: item.keywords.join(t("pb.listSeparator")) })}
          </p>
        )}
        <p className="sky:m-0 sky:text-secondary">
          {mine ? t("pb.mine") : t("pb.official")} · {t("pb.uses", { count: item.uses })}
        </p>
        <pre className="sky:m-0 sky:whitespace-pre-wrap sky:break-words sky:rounded-md sky:bg-muted sky:p-3 sky:font-mono sky:text-[11.5px] sky:leading-relaxed">
          {item.body}
        </pre>
      </div>
    </div>
  );
}
