import { Copy, Download, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import type { PlaybookRecord } from "../../../shared/playbooks/types.ts";

const act =
  "sky:flex sky:items-center sky:gap-1.5 sky:h-7 sky:px-2.5 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-xs sky:text-foreground sky:cursor-pointer sky:hover:bg-muted";
export function PlaybookDetail({
  item,
  onEdit,
  onCopy,
  onExport,
  onDelete,
}: {
  item: PlaybookRecord;
  onEdit: () => void;
  onCopy: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const mine = item.source === "mine";
  return (
    <div className="sky:flex sky:min-h-0 sky:flex-1 sky:flex-col">
      <div className="sky:flex sky:flex-wrap sky:items-center sky:gap-1 sky:px-4 sky:pt-3">
        <h3 className="sky:m-0 sky:mr-auto sky:min-w-0 sky:truncate sky:text-sm sky:font-medium">
          {item.name}
        </h3>
        {mine && (
          <button type="button" className={act} onClick={onEdit}>
            <Pencil size={13} />
            编辑
          </button>
        )}
        <button type="button" className={act} onClick={onCopy} title="复制为我的秘籍">
          <Copy size={13} />
          复制
        </button>
        <button type="button" className={act} onClick={onExport}>
          <Download size={13} />
          导出
        </button>
        {mine && (
          <button
            type="button"
            className={`${act} ${confirm ? "sky:text-danger" : ""}`}
            onClick={() => (confirm ? onDelete() : setConfirm(true))}
            onBlur={() => setConfirm(false)}
          >
            <Trash2 size={13} />
            {confirm ? "再次点击删除" : "删除"}
          </button>
        )}
      </div>
      <div className="sky:flex sky:flex-col sky:gap-2 sky:overflow-y-auto sky:p-4 sky:text-xs">
        {item.description && <p className="sky:m-0 sky:text-secondary">{item.description}</p>}
        {item.whenToUse && (
          <p className="sky:m-0">
            <b>何时使用：</b>
            {item.whenToUse}
          </p>
        )}
        {item.keywords.length > 0 && (
          <p className="sky:m-0 sky:text-secondary">关键词：{item.keywords.join("、")}</p>
        )}
        <p className="sky:m-0 sky:text-secondary">
          {mine ? "我的秘籍" : "官方精选（只读）"} · 使用 {item.uses} 次
        </p>
        <pre className="sky:m-0 sky:whitespace-pre-wrap sky:break-words sky:rounded-md sky:bg-muted sky:p-3 sky:font-mono sky:text-[11.5px] sky:leading-relaxed">
          {item.body}
        </pre>
      </div>
    </div>
  );
}
