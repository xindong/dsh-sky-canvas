import { useState } from "react";

const BASE = "/sky-canvas/api/dev";
const DEFAULT_ARGS = '{"type":"canvases"}';
const box =
  "sky:m-0 sky:max-h-48 sky:overflow-auto sky:rounded sky:border sky:border-border sky:p-2 sky:font-mono sky:text-xs sky:whitespace-pre-wrap";
const field =
  "sky:rounded sky:border sky:border-border sky:bg-transparent sky:p-1 sky:text-xs sky:text-foreground";

async function call(path: string, init?: RequestInit) {
  const response = await fetch(BASE + path, init);
  return JSON.stringify(await response.json(), null, 2);
}

/** Acts as the DSH Agent: shows what it would receive and runs the real tool definitions. */
export function AgentPanel({ sessionId }: { sessionId: string }) {
  const [context, setContext] = useState("");
  const [tool, setTool] = useState("inspect_canvas");
  const [args, setArgs] = useState(DEFAULT_ARGS);
  const [result, setResult] = useState("");
  return (
    <div className="sky:flex sky:flex-col sky:gap-2 sky:overflow-auto sky:p-3 sky:text-xs">
      <p className="sky:m-0 sky:text-tertiary">开发宿主 · 模拟 Agent（不发送聊天）</p>
      <button
        type="button"
        className={field}
        onClick={async () =>
          setContext(await call(`/agent-context?sessionId=${encodeURIComponent(sessionId)}`))
        }
      >
        查看 Agent 收到的上下文
      </button>
      {context && <pre className={box}>{context}</pre>}
      <input
        aria-label="工具名"
        className={field}
        value={tool}
        onChange={(event) => setTool(event.target.value)}
      />
      <textarea
        aria-label="工具参数"
        className={field}
        rows={5}
        value={args}
        onChange={(event) => setArgs(event.target.value)}
      />
      <button
        type="button"
        className={field}
        onClick={async () =>
          setResult(
            await call(`/tools/${encodeURIComponent(tool)}`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: args,
            }),
          )
        }
      >
        执行工具
      </button>
      {result && <pre className={box}>{result}</pre>}
    </div>
  );
}
