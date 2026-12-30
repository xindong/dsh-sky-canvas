import { Download } from "lucide-react";
import type { ExportedTemplate, TemplateInfo } from "../../../shared/schemas/flow-template.ts";
import { notify } from "../canvases/feedback.ts";
import { btn, en, row } from "../generation/common.ts";
import { request } from "./api.ts";

export function matchesTemplateFilter(item: TemplateInfo, raw: string) {
  const q = raw.trim().toLowerCase();
  if (!q) return true;
  return (
    item.name.toLowerCase().includes(q) ||
    item.description.toLowerCase().includes(q) ||
    item.steps.some((s) => s.name.toLowerCase().includes(q))
  );
}

export async function importTemplateFile(file: File) {
  const parsed = JSON.parse(await file.text()) as unknown;
  return request<TemplateInfo>("templates/import", { record: parsed });
}

export async function downloadTemplateJson(id: string, fallbackName: string) {
  const exported = await request<ExportedTemplate>(`templates/${encodeURIComponent(id)}`);
  const blob = new Blob([JSON.stringify(exported, null, 2)], { type: "application/json" });
  const safe = (exported.name || fallbackName || id).replace(/[\\/:*?"<>|]/g, "_").trim() || "flow";
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${safe}.skyflow.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function TemplateCard({
  item,
  busy,
  removing,
  onExpand,
  onConfirmRemove,
  onRemove,
}: {
  item: TemplateInfo;
  busy: boolean;
  removing: boolean;
  onExpand: () => void;
  onConfirmRemove: (confirming: boolean) => void;
  onRemove: () => void;
}) {
  const english = en();
  const meta = english
    ? `${item.slotCount} slots · ${item.stepCount} steps${item.uses ? ` · ${item.uses} uses` : ""}`
    : `${item.slotCount} 个插槽 · ${item.stepCount} 个步骤${item.uses ? ` · 使用 ${item.uses} 次` : ""}`;
  const chain = item.steps.map((s) => s.name).join(" → ");

  return (
    <div
      data-template-card={item.id}
      className="sky:flex sky:flex-col sky:gap-1.5 sky:rounded-lg sky:border sky:border-border sky:p-2"
    >
      <div className={row}>
        <strong className="sky:min-w-0 sky:flex-1 sky:truncate" title={item.name}>
          {item.name}
        </strong>
        <button
          type="button"
          disabled={busy}
          className={btn}
          aria-label={(english ? "Export " : "导出 ") + item.name}
          title={english ? "Export .skyflow.json" : "导出 .skyflow.json"}
          onClick={() =>
            void downloadTemplateJson(item.id, item.name).catch(() =>
              notify(english ? "Export failed" : "导出创作流失败", true),
            )
          }
        >
          <Download size={12} />
        </button>
      </div>
      {item.description && (
        <p className="sky:m-0 sky:line-clamp-2 sky:text-secondary">{item.description}</p>
      )}
      <div className="sky:text-[11px] sky:text-secondary">{meta}</div>
      {chain && (
        <div className="sky:truncate sky:text-[11px] sky:text-muted-foreground" title={chain}>
          {chain}
        </div>
      )}
      <div className={row}>
        <button
          disabled={busy}
          type="button"
          className={btn}
          onClick={() => (removing ? onConfirmRemove(false) : onExpand())}
        >
          {removing ? (english ? "Cancel" : "取消") : english ? "Insert" : "展开"}
        </button>
        <button
          disabled={busy}
          type="button"
          className={btn}
          onClick={() => (removing ? onRemove() : onConfirmRemove(true))}
        >
          {removing ? (english ? "Confirm delete" : "确认删除") : english ? "Delete" : "删除"}
        </button>
      </div>
    </div>
  );
}
