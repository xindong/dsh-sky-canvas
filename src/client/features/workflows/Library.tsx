import { Workflow, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { TemplateInfo } from "../../../shared/schemas/flow-template.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { btn, en, field, row } from "../generation/common.ts";
import { request } from "./api.ts";
import { group } from "./author.ts";
import { History } from "./History.tsx";

export const panel =
  "sky:absolute sky:right-[calc(var(--chat-width)+12px)] sky:top-14 sky:z-20 sky:w-72 sky:max-h-[70%] sky:overflow-auto sky:rounded-xl sky:border sky:border-border sky:bg-surface sky:p-3 sky:text-xs sky:text-foreground sky:shadow-lg";

type Props = { engine: ReadyBoard; canvasId: string };
export function Library({ engine, canvasId, button }: Props & { button: string }) {
  const [open, toggle] = useState(false);
  const english = en();
  const label = english ? "Workflows" : "创作流";
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) toggle(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggle(false);
    };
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
  useEffect(() => {
    let active = true;
    void request<TemplateInfo[]>("templates").then(
      (v) => {
        if (active) update(v);
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);
  async function apply(id: string, deleting: boolean) {
    if (busy) return;
    lock(true);
    fail(false);
    try {
      if (deleting) {
        await request("templates/remove", { id });
        update((prev) => prev?.filter((t) => t.id !== id));
        confirm(undefined);
      } else {
        await engine.save();
        const { frameId } = await request<{ frameId: string }>("templates/expand", {
          id,
          canvasId,
        });
        if (engine.host.isConnected) {
          await engine.refresh(true);
          engine.commands.focusNodes([frameId]);
        }
        close();
      }
    } catch {
      fail(true);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="sky:absolute sky:top-full sky:left-1/2 sky:mt-2 sky:flex sky:max-h-[65vh] sky:w-80 sky:-translate-x-1/2 sky:flex-col sky:gap-3 sky:overflow-auto sky:rounded-xl sky:border sky:border-border sky:bg-surface sky:p-3 sky:text-xs sky:text-foreground sky:shadow-lg">
      <div className={row}>
        <strong className="sky:grow">{english ? "Workflows" : "创作流"}</strong>
        <button
          type="button"
          className={btn}
          onClick={close}
          aria-label={english ? "Close" : "关闭"}
        >
          <X size={14} />
        </button>
      </div>
      <button
        type="button"
        disabled={busy}
        className={btn}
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
      {history ? (
        <History canvasId={canvasId} />
      ) : (
        <>
          <input
            className={field}
            value={filter}
            onChange={(e) => search(e.target.value)}
            placeholder={english ? "Search templates" : "搜索创作流"}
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
            ?.filter((t) => t.name.toLowerCase().includes(filter.trim().toLowerCase()))
            .map((t) => (
              <div key={t.id} className={row}>
                <span className="sky:min-w-0 sky:flex-1 sky:truncate" title={t.name}>
                  {t.name}
                </span>
                <button
                  disabled={busy}
                  type="button"
                  className={btn}
                  onClick={() => (remove === t.id ? confirm(undefined) : apply(t.id, false))}
                >
                  {remove === t.id ? (english ? "Cancel" : "取消") : english ? "Insert" : "展开"}
                </button>
                <button
                  disabled={busy}
                  type="button"
                  className={btn}
                  onClick={() => (remove === t.id ? apply(t.id, true) : confirm(t.id))}
                >
                  {remove === t.id
                    ? english
                      ? "Confirm delete"
                      : "确认删除"
                    : english
                      ? "Delete"
                      : "删除"}
                </button>
              </div>
            ))}
        </>
      )}
    </section>
  );
}
