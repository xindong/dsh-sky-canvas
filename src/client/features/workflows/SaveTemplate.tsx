import { useState } from "react";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { notify } from "../canvases/feedback.ts";
import { btn, en, field, row } from "../generation/common.ts";
import { request } from "./api.ts";

type Props = { engine: ReadyBoard; canvasId: string };
export function SaveTemplate({ engine, canvasId, frameId }: Props & { frameId: string }) {
  const [name, edit] = useState<string>();
  const [description, setDescription] = useState("");
  const [busy, lock] = useState(false);
  const english = en();
  if (name === undefined)
    return (
      <button
        className={btn}
        type="button"
        onClick={() => {
          const frame = engine.board.nodes.get(frameId);
          edit(frame?.name ?? "");
          setDescription(
            String((frame?.props as { description?: string } | undefined)?.description ?? ""),
          );
        }}
      >
        {english ? "Save template" : "存创作流"}
      </button>
    );
  return (
    <form
      className="sky:flex sky:flex-col sky:gap-1.5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !name.trim()) return;
        lock(true);
        try {
          await engine.save();
          await request("templates", {
            canvasId,
            frameId,
            name,
            ...(description.trim() ? { description: description.trim() } : {}),
          });
          edit(undefined);
          notify(english ? "Workflow saved" : "创作流已保存");
        } catch {
          notify(english ? "Check the frame and try again" : "请检查框内节点后重试", true);
        } finally {
          lock(false);
        }
      }}
    >
      <input
        maxLength={100}
        className={field + " sky:w-full"}
        value={name}
        onChange={(e) => edit(e.target.value)}
        aria-label={english ? "Template name" : "创作流名称"}
      />
      <input
        maxLength={400}
        className={field + " sky:w-full"}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={english ? "Optional description" : "可选说明"}
        aria-label={english ? "Template description" : "创作流说明"}
      />
      <div className={row}>
        <button type="submit" disabled={busy || !name.trim()} className={btn}>
          {english ? "Save" : "保存模板"}
        </button>
        <button type="button" className={btn} onClick={() => edit(undefined)}>
          {english ? "Cancel" : "取消"}
        </button>
      </div>
    </form>
  );
}
