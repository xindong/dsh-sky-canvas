import type { ToolResultNode } from "@deepseek-ai/dsh-client-ui-chat/client";
import type { PropsRuntime } from "@deepseek-ai/dsh-client-ui-slots/client";
import { z } from "zod";
import { resultMedia } from "../../../shared/schemas/aigc.ts";
import { en } from "./common.ts";

// Minimal view of the host-owned keyed slot, shared by ordinary and embedded chat.
declare module "@deepseek-ai/dsh-client-ui-slots/client" {
  interface SlotMap {
    "tool.call.toolview": {
      kind: "keyed";
      scope: "session";
      owner: {
        phase: "start" | "preparing" | "result";
        block: ToolResultNode;
        inspect?: () => void;
      };
    };
  }
}
const results = z.object({
  items: z.array(z.object({ media: resultMedia.optional(), status: z.string() })),
  pending: z.array(z.unknown()),
});
function read(text: string) {
  try {
    return results.safeParse(JSON.parse(text)).data;
  } catch {
    return undefined;
  }
}
export function ResultCard({ phase, block, inspect }: PropsRuntime<"tool.call.toolview">) {
  const english = en();
  const content =
    phase === "result"
      ? block.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("")
      : "";
  const data = read(content);
  const media = data?.items.flatMap((i) => (i.media ? [i.media] : [])) ?? [];
  const label =
    phase !== "result"
      ? english
        ? "Checking generation…"
        : "正在查询生成进度…"
      : block.isError
        ? english
          ? "Query failed"
          : "查询失败"
        : data?.pending.length
          ? english
            ? "Generating"
            : "生成中"
          : media.length
            ? english
              ? "Generation results"
              : "生成结果"
            : english
              ? "Generation details"
              : "生成详情";
  return (
    <div className="sky:my-2 sky:min-w-0 sky:space-y-2 sky:text-xs sky:text-secondary">
      <details>
        <summary className="sky:cursor-pointer">{label} · inspect_aigc</summary>
        {phase === "result" && (
          <pre className="sky:max-h-56 sky:overflow-auto sky:whitespace-pre-wrap sky:break-all">
            {block.call?.argsRaw}
            {"\n"}
            {content}
          </pre>
        )}
        {inspect && (
          <button
            type="button"
            className="sky:cursor-pointer sky:bg-transparent sky:border-0 sky:text-primary"
            onClick={inspect}
          >
            {english ? "Inspect" : "查看调用"}
          </button>
        )}
      </details>
      {media.map((m) => {
        const url = "/sky-canvas/api/assets/" + encodeURIComponent(m.assetId) + "/content";
        return (
          <div key={m.assetId} className="sky:flex sky:flex-col sky:items-start sky:gap-1.5">
            {m.kind === "image" ? (
              <a href={url} target="_blank" rel="noreferrer">
                <img
                  src={url}
                  alt={m.label}
                  className="sky:max-h-80 sky:max-w-full sky:rounded-lg sky:object-contain"
                />
              </a>
            ) : m.kind === "audio" ? (
              // biome-ignore lint/a11y/useMediaCaption: Generated speech has no caption track.
              <audio controls src={url} preload="metadata" className="sky:max-w-full" />
            ) : (
              // biome-ignore lint/a11y/useMediaCaption: Generated clips have no caption track.
              <video
                controls
                src={url}
                className="sky:max-h-80 sky:max-w-full sky:rounded-lg"
                preload="metadata"
              />
            )}
            <a href={url} download="" className="sky:text-primary">
              {m.label} · {english ? "Download" : "下载原件"}
            </a>
          </div>
        );
      })}
    </div>
  );
}
