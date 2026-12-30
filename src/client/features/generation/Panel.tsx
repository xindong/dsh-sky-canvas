// Source: Cindy sky-canvas ui/GenerationEditor.tsx (MIT).
import { ArrowUp } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { capability } from "../../../shared/schemas/generation.ts";
import { modelLabel } from "../../../shared/schemas/image-models.js";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import { pop } from "../canvases/motion.ts";
import { effectiveMediaKind } from "../previews/controls/media-utils.ts";
import { en, settings, useProviders } from "./common.ts";
import { useGenerationEdit } from "./edit-state.ts";
import { editable } from "./NodeEditor.tsx";
import { chosen, Options } from "./Options.tsx";
import { References } from "./References.tsx";
import { Select } from "./Select.tsx";

type Draft = { intent?: string; target?: string; options?: Record<string, string> };
const tabs = () =>
  (["image", "video", "audio"] as const).map((key, i) => ({
    key,
    label: (en() ? ["Image", "Video", "Audio"] : ["图片", "视频", "音频"])[i],
  }));

export function Panel({
  engine,
  id,
  previewStep,
}: {
  engine: ReadyBoard;
  id: string;
  previewStep: (id: string) => void;
}) {
  const { board } = engine;
  const english = en();
  const providers = useProviders();
  const prompt = useRef<HTMLTextAreaElement>(null);
  const props = (board.nodes.get(id)?.props ?? {}) as Record<string, unknown>;
  // The panel owns the text while it is open. Board events arrive later than the keystroke, and a
  // textarea rewritten in between drops an unfinished pinyin composition.
  const [draft, setDraft] = useState<Draft>(() => (props.draft ?? {}) as Draft);
  const incoming = board.connections
    .list()
    .filter((c) => c.target === id)
    .flatMap((c) => board.nodes.get(c.source) ?? []);
  const sources = incoming.filter((node) => effectiveMediaKind(node) === "image");
  const choices =
    providers.data?.flatMap((p) => p.models.map((m) => ({ p, m, id: p.id + "/" + m }))) ?? [];
  const selected = choices.find((x) => x.id === draft.target) ?? choices[0];
  const spec = selected && capability(selected.m);
  const intent = draft.intent ?? "";
  const tooMany = !!spec && sources.length > spec.maxImages;
  // Videos that start from pictures take their shape.
  const fixed = spec?.kind === "video" && sources.length > 0 && sources.length < 3;
  const fields = Object.entries(spec?.hints ?? {}).filter(([k]) => !(fixed && k === "ratio"));
  const params = chosen(fields, draft.options ?? {});
  const hasText = incoming.some((node) => node.type === "text" || node.type === "llm");
  const ready = !!selected && (hasText || !!intent.trim()) && !tooMany;
  useEffect(() => prompt.current?.focus({ preventScroll: true }), []);

  // Drafts are saved with the canvas but stay out of undo history.
  function change(patch: Draft) {
    const node = board.nodes.get(id);
    if (!node || !editable(board, id)) return;
    const defaults = selected && !draft.target ? { target: selected.id, options: params } : {};
    const next = { ...defaults, ...draft, ...patch };
    if (JSON.stringify(next) === JSON.stringify(draft)) return;
    setDraft(next);
    board.transaction(
      "Generation draft",
      () =>
        board.nodes.update(id, {
          props: { ...(node.props as object), draft: next },
        } as never),
      { origin: "ui", recordHistory: false } as never,
    );
  }
  useEffect(() => {
    if (!selected || draft.target) return;
    const node = board.nodes.get(id);
    if (!node || !editable(board, id)) return;
    const next = { ...draft, target: selected.id, options: params };
    setDraft(next);
    board.transaction(
      "Generation draft",
      () =>
        board.nodes.update(id, {
          props: { ...(node.props as object), draft: next },
        } as never),
      { origin: "ui", recordHistory: false } as never,
    );
  }, [board, draft, id, params, selected]);

  function run() {
    if (!ready || !editable(board, id)) return;
    change({ target: selected.id, intent, options: params });
    useGenerationEdit.getState().setEditingId(undefined);
    previewStep(id);
  }
  return (
    <motion.section
      {...pop(0)}
      aria-label={english ? "Generate" : "生成"}
      data-generation-editor
      className="sky:pointer-events-auto sky:flex sky:w-[min(388px,calc(100vw-20px))] sky:flex-col sky:gap-1 sky:rounded-xl sky:border sky:border-border sky:bg-surface sky:p-[5px] sky:text-xs sky:shadow-lg"
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") {
          if (useGenerationEdit.getState().editingId === id)
            useGenerationEdit.getState().setEditingId(undefined);
          else board.selection.clear();
        }
      }}
    >
      <References nodes={sources} />
      <textarea
        ref={prompt}
        aria-label={english ? "Generation prompt" : "生成要求"}
        rows={2}
        maxLength={8000}
        value={intent}
        placeholder={
          spec?.kind === "audio"
            ? english
              ? "Text to read aloud"
              : "输入要朗读的原文"
            : english
              ? "Describe what to generate…"
              : "填写生成要求，或连接参考素材…"
        }
        className="sky:max-h-36 sky:min-h-13 sky:resize-none sky:[field-sizing:content] sky:border-0 sky:bg-transparent sky:px-2 sky:py-1.5 sky:text-[13px] sky:leading-relaxed sky:text-foreground sky:outline-none"
        onChange={(e) => change({ intent: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          run();
        }}
      />
      <div className="sky:flex sky:flex-wrap sky:items-center sky:gap-0.5">
        {selected && spec ? (
          <>
            <Select
              chip
              label={english ? "Model" : "模型"}
              value={selected.id}
              choices={choices.map((x) => x.id)}
              names={choices.map((x) =>
                choices.filter((other) => other.m === x.m).length > 1
                  ? modelLabel(x.m) + " · " + x.p.name
                  : modelLabel(x.m),
              )}
              tabs={tabs()}
              group={(key) => capability(key.slice(key.indexOf("/") + 1)).kind}
              onChange={(target) => change({ target, options: {} })}
            />
            <Options
              key={selected.id}
              options={Object.fromEntries(fields)}
              params={params}
              change={(options) => change({ options })}
            />
          </>
        ) : (
          <button
            type="button"
            className="sky:h-7 sky:rounded-md sky:border-0 sky:bg-transparent sky:px-2 sky:text-primary sky:cursor-pointer"
            onClick={() => settings("providers")}
          >
            {english ? "Add an AIGC provider" : "添加 AIGC 供应商"}
          </button>
        )}
        <button
          type="button"
          aria-label={english ? "Generate" : "开始生成"}
          title={
            selected
              ? (english ? "Preview generation · " : "预览生成 · ") + selected.p.base
              : undefined
          }
          disabled={!ready}
          className="sky:ml-auto sky:grid sky:size-7 sky:place-items-center sky:rounded-md sky:border-0 sky:bg-transparent sky:text-foreground sky:cursor-pointer sky:enabled:hover:bg-muted sky:disabled:opacity-40 sky:disabled:cursor-default"
          onClick={run}
        >
          <ArrowUp size={16} />
        </button>
      </div>
      {tooMany && (
        <span role="alert" className="sky:px-2 sky:pb-1 sky:text-danger">
          {(english ? "Max image references " : "最多参考图 ") + spec?.maxImages}
        </span>
      )}
    </motion.section>
  );
}
