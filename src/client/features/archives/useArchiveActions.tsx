import { useQueryClient } from "@tanstack/react-query";
import { Download, ImageDown, Upload } from "lucide-react";
import { useRef } from "react";
import { useT } from "../../i18n/index.ts";
import { api } from "../../lib/api.ts";
import { beginOperation, notify } from "../canvases/feedback.ts";
import { useCanvasState } from "../canvases/state.ts";

const style =
  "sky:flex sky:items-center sky:justify-center sky:min-w-0 sky:gap-[3px] sky:h-[30px] sky:px-1 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:cursor-pointer sky:text-foreground sky:hover:bg-muted sky:disabled:opacity-40 sky:disabled:cursor-default";
export function useArchiveActions(
  canvas: { id: string; name: string } | undefined,
  save: (() => Promise<void>) | undefined,
  close: () => void,
  exportPng?: (name: string) => Promise<{ filename: string; selectedOnly: boolean }>,
) {
  const input = useRef<HTMLInputElement>(null);
  const t = useT();
  const queries = useQueryClient();
  const perform = async (kind: "export" | "import", file?: File) => {
    let release: (() => void) | undefined;
    try {
      release = beginOperation(
        kind === "export" ? t("archive.exporting") : t("archive.importing"),
        kind === "export" ? t("archive.exportingHint") : t("archive.importingHint"),
      );
      await save?.();
      if (kind === "export") {
        if (!canvas) throw new Error(t("archive.pickFirst"));
        const response = await api["sky-canvas"].api.canvases[":id"].archive.$get({
          param: { id: canvas.id },
        });
        if (!response.ok) throw new Error(t("archive.exportFailed"));
        const url = URL.createObjectURL(await response.blob());
        try {
          const link = document.createElement("a");
          link.href = url;
          link.download = `${canvas.name.replace(/[\\/:*?"<>|]/g, "_")}.skycanvas.zip`;
          link.click();
          const missing = Number(response.headers.get("X-Sky-Missing-Assets") || 0);
          notify(
            missing
              ? t("archive.exportedMissing", { missing })
              : t("archive.exported", { name: link.download }),
          );
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      } else {
        if (!file) return;
        const form = new FormData();
        form.set("file", file);
        const response = await fetch("/sky-canvas/api/archives", { method: "POST", body: form });
        if (!response.ok) throw new Error(t("archive.invalid"));
        const result = await response.json();
        if (!result.item) throw new Error(t("archive.importFailed"));
        await queries.invalidateQueries({ queryKey: ["sky-canvas", "canvases"] });
        useCanvasState.getState().select(result.item.id);
        notify(
          t("archive.imported", {
            name: result.canvasName,
            nodes: result.nodeCount,
            assets: result.assetCount,
          }),
        );
      }
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : String(cause), true);
    } finally {
      release?.();
    }
  };
  const pngExport = async () => {
    let release: (() => void) | undefined;
    try {
      if (!exportPng || !canvas) return;
      release = beginOperation(t("archive.pngRendering"), t("archive.pngHint"));
      const result = await exportPng(canvas.name);
      notify(
        result.selectedOnly
          ? t("archive.pngSelection", { name: result.filename })
          : t("archive.pngDone", { name: result.filename }),
      );
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : String(cause), true);
    } finally {
      release?.();
    }
  };
  return {
    controls: (
      <div className="sky:grid sky:grid-cols-3 sky:border-t sky:border-border sky:mt-[3px] sky:pt-[3px]">
        <button
          type="button"
          disabled={!exportPng || !canvas}
          aria-label={t("archive.png")}
          title={t("archive.png")}
          className={style}
          onClick={() => {
            close();
            void pngExport();
          }}
        >
          <ImageDown size={14} className="sky:shrink-0" />
          <span className="sky:truncate sky:text-[11px]">{t("archive.png")}</span>
        </button>
        <button
          type="button"
          disabled={!save || !canvas}
          aria-label={t("archive.export")}
          title={t("archive.export")}
          className={style}
          onClick={() => {
            close();
            void perform("export");
          }}
        >
          <Download size={14} className="sky:shrink-0" />
          <span className="sky:truncate sky:text-[11px]">{t("archive.export")}</span>
        </button>
        <button
          type="button"
          disabled={!save}
          aria-label={t("archive.import")}
          title={t("archive.import")}
          className={style}
          onClick={() => {
            close();
            input.current?.click();
          }}
        >
          <Upload size={14} className="sky:shrink-0" />
          <span className="sky:truncate sky:text-[11px]">{t("archive.import")}</span>
        </button>
      </div>
    ),
    input: (
      <input
        ref={input}
        aria-label={t("archive.importLabel")}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void perform("import", file);
        }}
      />
    ),
  };
}
