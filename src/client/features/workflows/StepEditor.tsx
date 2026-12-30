import type { BoardNode, JsonValue } from "pixiboardjs/core";
import { cleanPlaybookIds } from "../../../shared/playbooks/step-prompt.ts";
import { capability } from "../../../shared/schemas/generation.ts";
import { modelLabel } from "../../../shared/schemas/image-models.ts";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { btn, en, field, row, settings, useProviders } from "../generation/common.ts";
import { chosen, Options } from "../generation/Options.tsx";
import { Select } from "../generation/Select.tsx";
import { stepActions } from "./author.ts";
import { PlaybookPicker } from "./PlaybookPicker.tsx";

type Draft = {
  target?: string;
  intent?: string;
  options?: Record<string, string>;
  playbookIds?: string[];
};
export function StepEditor({
  engine,
  node,
  preview,
}: {
  engine: ReadyBoard;
  node: BoardNode;
  preview: () => void;
}) {
  const { board } = engine;
  const english = en();
  const id = node.id,
    frame = node.parentId;
  const props = node.props as {
    status?: string;
    prompt?: string;
    output?: string;
    outputFormat?: string;
    playbookIds?: string[];
    draft?: Draft;
  };
  const draft = props.draft ?? {};
  const providers = useProviders();
  const media = node.type === "processing",
    llm = node.type === "llm";
  const writable = ["idle", "succeeded", "failed", "cancelled"].includes(props.status ?? "idle");
  const choices =
    providers.data?.flatMap((p) =>
      p.models.map((m) => ({ id: p.id + "/" + m, name: p.name + " · " + modelLabel(m), model: m })),
    ) ?? [];
  const selected = choices.find((c) => c.id === draft.target);
  const hints = selected ? capability(selected.model).hints : {};
  const refs = node.assetRefs ?? {};
  const outputs = Object.keys(refs).filter((k) => k.startsWith("output:"));
  const playbookIds = cleanPlaybookIds(media ? draft.playbookIds : props.playbookIds);
  const change = (patch: Record<string, JsonValue>) => {
    const current = board.nodes.get(id);
    if (!current || current.parentId !== frame || !writable) return;
    board.nodes.update(id, {
      props: { ...(current.props as Record<string, JsonValue>), ...patch },
    });
  };
  const setPlaybooks = (next: string[]) => {
    if (media) {
      const nextDraft: Record<string, JsonValue> = { ...(draft as Record<string, JsonValue>) };
      if (next.length) nextDraft.playbookIds = next;
      else delete nextDraft.playbookIds;
      change({ draft: nextDraft });
    } else {
      const current = (board.nodes.get(id)?.props ?? {}) as Record<string, JsonValue>;
      if (!writable) return;
      const copy = { ...current };
      if (next.length) copy.playbookIds = next;
      else delete copy.playbookIds;
      board.nodes.update(id, { props: copy });
    }
  };
  return (
    <div className="sky:flex sky:flex-col sky:gap-3">
      <div className={row}>
        {frame && (
          <button type="button" className={btn} onClick={() => engine.commands.focusNodes([frame])}>
            {english ? "Back to workflow" : "返回创作流"}
          </button>
        )}
        <strong>{llm ? "LLM" : node.name}</strong>
      </div>
      {(media || llm) && (
        <>
          <PlaybookPicker value={playbookIds} disabled={!writable} onChange={setPlaybooks} />
          <textarea
            className={field + " sky:min-h-24"}
            disabled={!writable}
            maxLength={8000}
            aria-label={
              llm ? (english ? "Instructions" : "推理指令") : english ? "Prompt" : "生成描述"
            }
            value={(llm ? props.prompt : draft.intent) ?? ""}
            placeholder={english ? "Upstream text is added automatically" : "自动接入上游文本"}
            onChange={(e) =>
              change(
                llm ? { prompt: e.target.value } : { draft: { ...draft, intent: e.target.value } },
              )
            }
          />
        </>
      )}
      {llm && writable && (
        <Select
          label={english ? "Output" : "输出格式"}
          value={props.outputFormat ?? "text"}
          choices={["text", "json"]}
          names={[english ? "Text" : "文本", "JSON"]}
          onChange={(outputFormat) => change({ outputFormat })}
        />
      )}
      {llm && props.output && (
        <p className="sky:whitespace-pre-wrap sky:break-words">{props.output}</p>
      )}
      {media && writable && (
        <>
          {choices.length ? (
            <Select
              label={english ? "Model" : "生成模型"}
              choices={["", ...choices.map((c) => c.id)]}
              names={[english ? "Choose a model" : "选择模型", ...choices.map((c) => c.name)]}
              value={selected?.id ?? ""}
              onChange={(target) => {
                if (target)
                  change({
                    draft: {
                      intent: draft.intent ?? "",
                      target,
                      options: {},
                      ...(playbookIds.length ? { playbookIds } : {}),
                    },
                  });
              }}
            />
          ) : (
            <button type="button" className={btn} onClick={() => settings("providers")}>
              {english ? "Configure models" : "配置模型"}
            </button>
          )}
          <div className={row}>
            <Options
              options={hints}
              params={draft.options ?? {}}
              change={(options) =>
                change({ draft: { ...draft, options: chosen(Object.entries(hints), options) } })
              }
            />
          </div>
          {outputs.length > 1 && (
            <Select
              label={english ? "Primary result" : "主结果"}
              value={outputs.find((k) => refs[k].assetId === refs.primary?.assetId) ?? outputs[0]}
              choices={outputs}
              names={outputs.map((_, i) => (english ? "Result " : "结果 ") + (i + 1))}
              onChange={(k) =>
                board.nodes.update(id, {
                  assetRefs: {
                    ...refs,
                    primary: refs[k],
                    preview: { assetId: refs[k].assetId, variant: "preview" },
                  },
                })
              }
            />
          )}
        </>
      )}
      <div className={row}>
        {(media || llm) && (
          <button type="button" className={btn} disabled={!writable} onClick={preview}>
            {media ? (english ? "Generate" : "生成") : english ? "Run" : "执行"}
          </button>
        )}
        {frame &&
          stepActions(engine, frame, id).map((a) => (
            <button type="button" className={btn} key={a.label} onClick={a.run}>
              + {a.label}
            </button>
          ))}
      </div>
    </div>
  );
}
