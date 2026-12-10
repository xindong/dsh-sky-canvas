import { useQueryClient } from "@tanstack/react-query";
import { Download, ImageDown, Upload } from "lucide-react";
import { useRef } from "react";
import { api } from "../../lib/api.ts";
import { beginOperation, notify } from "../canvases/feedback.ts";
import { useCanvasState } from "../canvases/state.ts";

const style =
  "sky:flex sky:items-center sky:justify-center sky:gap-1 sky:h-[30px] sky:flex-1 sky:px-2 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:cursor-pointer sky:text-[11px] sky:text-foreground sky:hover:bg-muted sky:disabled:opacity-40 sky:disabled:cursor-default";
export function useArchiveActions(
  canvas: { id: string; name: string } | undefined,
  save: (() => Promise<void>) | undefined,
  close: () => void,
  exportPng?: (name: string) => Promise<{ filename: string; selectedOnly: boolean }>,
) {
  const input = useRef<HTMLInputElement>(null);
  const queries = useQueryClient();
  const perform = async (kind: "export" | "import", file?: File) => {
    let release: (() => void) | undefined;
    try {
      release = beginOperation(
        kind === "export" ? "正在打包画布" : "正在导入画布",
        kind === "export" ? "正在整理节点与原始素材…" : "正在解包并校验备份文件…",
      );
      await save?.();
      if (kind === "export") {
        if (!canvas) throw new Error("请先选择画布");
        const response = await api["sky-canvas"].api.canvases[":id"].archive.$get({
          param: { id: canvas.id },
        });
        if (!response.ok) throw new Error("画布备份导出失败");
        const url = URL.createObjectURL(await response.blob());
        try {
          const link = document.createElement("a");
          link.href = url;
          link.download = `${canvas.name.replace(/[\\/:*?"<>|]/g, "_")}.skycanvas.zip`;
          link.click();
          const missing = Number(response.headers.get("X-Sky-Missing-Assets") || 0);
          notify(
            missing ? `已导出画布，缺少 ${missing} 份原始素材` : `已导出画布备份 ${link.download}`,
          );
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      } else {
        if (!file) return;
        const form = new FormData();
        form.set("file", file);
        const response = await fetch("/sky-canvas/api/archives", { method: "POST", body: form });
        if (!response.ok) throw new Error("这不是有效的无界画布备份文件，或文件已损坏");
        const result = await response.json();
        if (!result.item) throw new Error("画布导入失败");
        await queries.invalidateQueries({ queryKey: ["sky-canvas", "canvases"] });
        useCanvasState.getState().select(result.item.id);
        notify(
          `已导入「${result.canvasName}」，${result.nodeCount} 个节点、${result.assetCount} 份素材`,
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
      release = beginOperation("正在导出 PNG", "正在渲染画布…");
      const result = await exportPng(canvas.name);
      notify(result.selectedOnly ? `已导出选区 ${result.filename}` : `已导出 ${result.filename}`);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : String(cause), true);
    } finally {
      release?.();
    }
  };
  return {
    controls: (
      <div className="sky:flex sky:border-t sky:border-border sky:mt-[3px] sky:pt-[3px]">
        <button
          type="button"
          disabled={!exportPng || !canvas}
          aria-label="导出 PNG"
          className={style}
          onClick={() => {
            close();
            void pngExport();
          }}
        >
          <ImageDown size={14} />
          导出 PNG
        </button>
        <button
          type="button"
          disabled={!save || !canvas}
          aria-label="导出画布"
          className={style}
          onClick={() => {
            close();
            void perform("export");
          }}
        >
          <Download size={14} />
          导出画布
        </button>
        <button
          type="button"
          disabled={!save}
          aria-label="导入画布"
          className={style}
          onClick={() => {
            close();
            input.current?.click();
          }}
        >
          <Upload size={14} />
          导入画布
        </button>
      </div>
    ),
    input: (
      <input
        ref={input}
        aria-label="导入画布备份"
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
