import { Upload, Workflow, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { TemplateInfo } from "../../../shared/schemas/flow-template.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { notify } from "../canvases/feedback.ts";
import { btn, en, field, row } from "../generation/common.ts";
import { request } from "./api.ts";
import { group } from "./author.ts";
import { History } from "./History.tsx";
import { importTemplateFile, matchesTemplateFilter, TemplateCard } from "./TemplateCard.tsx";

export const panel =
  "sky:absolute sky:right-[calc(var(--chat-width)+12px)] sky:top-14 sky:z-20 sky:w-72 sky:max-h-[70%] sky:overflow-auto sky:rounded-xl sky:border sky:border-border sky:bg-surface sky:p-3 sky:text-xs sky:text-foreground sky:shadow-lg";

type Props = { engine: ReadyBoard; canvasId: string };
export function Library({ engine, canvasId, button }: Props & { button: string }) {
  const [open, toggle] = useState(false);
  const label = en() ? "Workflows" : "创作流";
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !root.current?.contains(e.target as Node) && toggle(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && toggle(false);
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={root}>
      <button
        type="button"
        className={button}
        aria-label={label}
        title={label}
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Workflow size={14} />
        <span className="sky:@max-[540px]:hidden">{label}</span>
      </button>
      {open && <Templates engine={engine} canvasId={canvasId} close={() => toggle(false)} />}
    </div>
  );
}

function Templates({ engine, canvasId, close }: Props & { close: () => void }) {
  const english = en();
  const [list, update] = useState<TemplateInfo[]>();
  const [history, showHistory] = useState(false);
  const [filter, search] = useState("");
  const [remove, confirm] = useState<string>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void request<TemplateInfo[]>("templates").then(
      (v) => active && update(v),
      () => active && fail(true),
    );
    return () => {
      active = false;
    };
  }, []);

  async function runLocked(work: () => Promise<void>, onError?: () => void) {
    if (busy) return;
    lock(true);
    fail(false);
    try {
      await work();
    } catch {
      fail(true);
      onError?.();
    } finally {
      lock(false);
    }
  }
  const importFile = (file: File) =>
    runLocked(
      async () => {
        const created = await importTemplateFile(file);
        update((prev) => [created, ...(prev ?? [])]);
        notify(english ? `Imported "${created.name}"` : `已导入创作流「${created.name}」`);
      },
      () => notify(english ? "Import failed" : "导入创作流失败", true),
    );
  const apply = (id: string, deleting: boolean) =>
    runLocked(async () => {
      if (deleting) {
        await request("templates/remove", { id });
        update((prev) => prev?.filter((t) => t.id !== id));
        confirm(undefined);
        return;
      }
      await engine.save();
      const { frameId } = await request<{ frameId: string }>("templates/expand", { id, canvasId });
      if (engine.host.isConnected) {
        await engine.refresh(true);
        engine.commands.focusNodes([frameId]);
      }
      close();
    });

  return (
    <section className="sky:absolute sky:top-full sky:left-1/2 sky:mt-2 sky:flex sky:max-h-[65vh] sky:w-80 sky:-translate-x-1/2 sky:flex-col sky:gap-2.5 sky:overflow-auto sky:rounded-xl sky:border sky:border-border sky:bg-surface sky:p-3 sky:text-xs sky:text-foreground sky:shadow-lg">
      <div className={row}>
        <strong className="sky:grow">{english ? "Workflows" : "创作流"}</strong>
        <button
          type="button"
          className={btn}
          disabled={busy}
          title={english ? "Import .skyflow.json" : "导入 .skyflow.json"}
          aria-label={english ? "Import template" : "导入模板"}
          onClick={() => fileRef.current?.click()}
        >
          <Upload size={13} />
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,.skyflow.json,application/json"
          hidden
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) void importFile(file);
          }}
        />
        <button
          type="button"
          className={btn}
          onClick={close}
          aria-label={english ? "Close" : "关闭"}
        >
          <X size={14} />
        </button>
      </div>
      <div className={row}>
        <button
          type="button"
          disabled={busy}
          className={`${btn} sky:flex-1`}
          onClick={() => {
            group(engine);
            close();
          }}
        >
          {english ? "New workflow frame" : "新建创作流容器"}
        </button>
        <button className={btn} type="button" onClick={() => showHistory(!history)}>
          {history ? (english ? "Templates" : "创作流模板") : english ? "Run history" : "执行记录"}
        </button>
      </div>
      {history ? (
        <History canvasId={canvasId} />
      ) : (
        <>
          <input
            className={field}
            value={filter}
            onChange={(e) => search(e.target.value)}
            placeholder={english ? "Search templates or steps…" : "搜索创作流或步骤…"}
          />
          {error && (
            <p role="alert">
              {english ? "Could not load or update template" : "读取或更新创作流失败"}
            </p>
          )}
          {list?.length === 0 && (
            <p>
              {english ? "Save a frame to use it here." : "选中创作流容器，保存后可在这里复用。"}
            </p>
          )}
          {list
            ?.filter((t) => matchesTemplateFilter(t, filter))
            .map((t) => (
              <TemplateCard
                key={t.id}
                item={t}
                busy={busy}
                removing={remove === t.id}
                onExpand={() => void apply(t.id, false)}
                onConfirmRemove={(v) => confirm(v ? t.id : undefined)}
                onRemove={() => void apply(t.id, true)}
              />
            ))}
        </>
      )}
    </section>
  );
}
