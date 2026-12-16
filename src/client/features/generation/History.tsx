import { useQuery } from "@tanstack/react-query";
import { History as HistoryIcon } from "lucide-react";
import { useState } from "react";
import { active, type Job } from "../../../shared/schemas/generation.ts";
import { modelLabel } from "../../../shared/schemas/image-models.js";
import { btn, en, panel, read, row, rpc, status } from "./common.ts";
export function History() {
  const english = en();
  const [error, fail] = useState(false);
  const list = useQuery({
    queryKey: ["generation", "history"],
    queryFn: async () => read<Job[]>(await rpc.history.$get()),
    refetchInterval: 2000,
  });
  async function action(id: string, op: "download" | "cancel" | "resume") {
    if (
      op === "cancel" &&
      !confirm(
        english
          ? "Stop local tracking? Provider charges may apply."
          : "停止本地跟踪？供应商仍可能计费。",
      )
    )
      return;
    try {
      const result = await read<{ ok: boolean }>(await rpc.action.$post({ json: { id, op } }));
      fail(!result.ok);
      await list.refetch();
    } catch {
      fail(true);
    }
  }
  return (
    <div
      role="tabpanel"
      aria-label={english ? "History" : "生成记录"}
      className={panel + " sky:flex-1"}
    >
      {(error || list.error) && (
        <span role="alert">{english ? "Please refresh history" : "操作失败，请刷新记录"}</span>
      )}
      {!list.data?.length && !list.isLoading && !list.error && (
        <div className="sky:m-auto sky:grid sky:justify-items-center sky:gap-3 sky:text-secondary">
          <HistoryIcon size={24} />
          {english ? "No generations yet" : "暂无生成记录"}
        </div>
      )}
      {list.data?.map((j) => (
        <details key={j.id} className="sky:border-b sky:border-border sky:pb-2 sky:break-all">
          <summary className="sky:cursor-pointer">
            <strong>
              {status(j.status)} {active(j) && j.progress !== undefined && j.progress + "%"}
            </strong>{" "}
            · {modelLabel(j.model)} · {new Date(j.created).toLocaleString()}
          </summary>
          <p className="sky:whitespace-pre-wrap">{j.prompt}</p>
          <p className="sky:text-secondary">
            {j.canvasId ?? (english ? "Chat" : "对话")} ·{" "}
            {Object.values({ ...j.params, ...j.compiled })
              .map(String)
              .join(" · ")}{" "}
            {j.http && "HTTP " + j.http} {j.remote} {j.error}
          </p>
          <div className={row}>
            {active(j) && (
              <button type="button" className={btn} onClick={() => action(j.id, "cancel")}>
                {english ? "Stop tracking" : "取消跟踪"}
              </button>
            )}
            {j.status === "retry" && (
              <button type="button" className={btn} onClick={() => action(j.id, "download")}>
                {english ? "Retry download" : "重试下载"}
              </button>
            )}
            {j.status === "unknown" &&
              (j.remote ? (
                <button type="button" className={btn} onClick={() => action(j.id, "resume")}>
                  {english ? "Resume tracking" : "继续查询"}
                </button>
              ) : english ? (
                "Check billing before resubmitting."
              ) : (
                "请先核实供应商账单，避免重复提交。"
              ))}
            {j.assetId && (
              <a
                className="sky:text-primary"
                href={"/sky-canvas/api/assets/" + encodeURIComponent(j.assetId) + "/content"}
                download=""
              >
                {english ? "Download result" : "下载结果"}
              </a>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}
