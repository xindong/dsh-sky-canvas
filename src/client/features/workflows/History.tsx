import { useEffect, useState } from "react";
import type { Run } from "../../../shared/schemas/workflow.ts";
import { btn, en, row } from "../generation/common.ts";
import { request } from "./api.ts";

const states: Record<string, string> = {
  input: "输入",
  pending: "待执行",
  running: "执行中",
  succeeded: "已完成",
  cached: "复用",
  blocked: "依赖未完成",
  failed: "失败",
  unknown: "结果待核实",
  cancelled: "已取消",
};
export function History({ canvasId }: { canvasId: string }) {
  const [runs, set] = useState<Run[]>();
  const [error, fail] = useState(false);
  const [busy, lock] = useState(false);
  const english = en();
  const state = (s: string) => (english ? s : (states[s] ?? s));
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const items = await request<Run[]>("history/" + encodeURIComponent(canvasId));
        if (!active) return;
        set(items);
        fail(false);
        if (items.some((r) => r.status === "running")) timer = setTimeout(load, 2000);
      } catch {
        if (!active) return;
        fail(true);
        timer = setTimeout(load, 3000);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [canvasId]);
  async function cancel(id: string) {
    lock(true);
    try {
      const run = await request<Run>("cancel", { id });
      set((old) => old?.map((r) => (r.id === id ? run : r)));
    } catch {
      fail(true);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      {error && <p role="alert">{english ? "Could not update history" : "更新记录失败"}</p>}
      {runs?.length === 0 && <p>{english ? "No runs yet" : "暂无执行记录"}</p>}
      {runs?.map((run) => (
        <details key={run.id}>
          <summary className="sky:cursor-pointer">
            {new Date(run.created).toLocaleString()} · {state(run.status)}
          </summary>
          <div className={row + " sky:my-2"}>
            {run.nodeId ? (english ? "Step · " : "节点 · ") + run.nodeId : run.frameId}
            {run.status === "running" && (
              <button type="button" disabled={busy} className={btn} onClick={() => cancel(run.id)}>
                {english ? "Cancel" : "取消执行"}
              </button>
            )}
          </div>
          {run.steps.map((s) => (
            <div key={s.id} className="sky:my-2 sky:break-words">
              {s.generation?.model ?? s.type} · {state(s.state)}
              <div className="sky:whitespace-pre-wrap sky:text-muted-foreground">
                {s.output ?? s.prompt}
              </div>
              {s.asset && (
                <a
                  className="sky:text-primary"
                  href={"/sky-canvas/api/assets/" + encodeURIComponent(s.asset) + "/content"}
                  download
                >
                  {english ? "Download" : "下载"} · {s.asset}
                </a>
              )}
            </div>
          ))}
        </details>
      ))}
    </>
  );
}
