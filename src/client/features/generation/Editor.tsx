import { useRef, useState } from "react";
import { capability, requestSchema } from "../../../shared/schemas/generation.ts";
import { modelLabel } from "../../../shared/schemas/image-models.js";
import type { ReadyBoard } from "../canvases/BoardSurface.tsx";
import {
  btn,
  en,
  field,
  panel,
  read,
  row,
  rpc,
  settings,
  useGeneration,
  useProviders,
} from "./common.ts";
import { Options } from "./Options.tsx";

const close = () => useGeneration.setState({ draft: undefined });
export function Editor({ engine }: { engine: ReadyBoard }) {
  const draft = useGeneration((s) => s.draft);
  const providers = useProviders();
  const english = en();
  const [model, choose] = useState("");
  const [prompt, write] = useState("");
  const [custom, update] = useState<{ id: string; values: Record<string, string> }>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [removed, omit] = useState<string[]>([]);
  const id = useRef(crypto.randomUUID());
  if (!draft) return null;
  const sources = draft.sources.filter((x) => !removed.includes(x));
  const choices =
    providers.data?.flatMap((p) => p.models.map((m) => ({ p, m, id: p.id + "/" + m }))) ?? [];
  const selected = choices.find((x) => x.id === model) ?? choices[0];
  const params = custom && custom.id === selected?.id ? custom.values : {};
  const spec = selected && capability(selected.m);
  async function start() {
    if (!draft || !selected || busy) return;
    const result = requestSchema.safeParse({
      ...draft,
      id: id.current,
      sources,
      model: selected.m,
      providerId: selected.p.id,
      params: {
        ...Object.fromEntries(
          Object.entries(capability(selected.m).options).map(([k, v]) => [k, v[0] ?? ""]),
        ),
        ...params,
      },
      prompt,
    });
    if (!result.success) {
      fail(english ? "Check prompt, references and options." : "请检查文本、参考图和参数。");
      return;
    }
    lock(true);
    try {
      await engine.save();
      await read(await rpc.start.$post({ json: result.data }));
      if (useGeneration.getState().draft === draft) close();
    } catch {
      fail(english ? "Check history before retrying." : "请先检查生成记录及参考图片，再重试。");
    } finally {
      lock(false);
    }
  }
  return (
    <div className="sky:absolute sky:inset-0 sky:z-40 sky:grid sky:place-items-center sky:bg-platform/55 sky:pr-[var(--chat-width)]">
      <section
        role="dialog"
        aria-label={english ? "Generate" : "生成"}
        className={
          panel +
          " sky:max-h-[90%] sky:w-[min(460px,95%)] sky:rounded-xl sky:bg-surface sky:shadow-lg"
        }
      >
        <div className={row}>
          <strong className="sky:flex-1">{english ? "Generate" : "生成"}</strong>
          <button type="button" className={btn} onClick={() => settings("providers")}>
            {english ? "Providers" : "供应商"}
          </button>
          <button type="button" className={btn} onClick={close}>
            {english ? "Close" : "关闭"}
          </button>
        </div>
        {sources.length > 0 && (
          <div className={row}>
            {sources.map((s) => {
              const asset = engine.board.nodes.get(s)?.assetRefs?.primary?.assetId;
              return (
                <button
                  key={s}
                  className={btn}
                  type="button"
                  onClick={() => {
                    omit([...removed, s]);
                    engine.board.selection.set(engine.board.selection.get().filter((x) => x !== s));
                  }}
                >
                  {asset && (
                    <img
                      alt={s}
                      width={44}
                      height={44}
                      className="sky:object-contain"
                      src={"/sky-canvas/api/assets/" + encodeURIComponent(asset) + "/content"}
                    />
                  )}{" "}
                  ×
                </button>
              );
            })}
          </div>
        )}
        {selected && spec ? (
          <>
            <select
              aria-label={english ? "Model" : "模型"}
              className={field}
              value={selected.id}
              onChange={(e) => {
                choose(e.target.value);
                update(undefined);
              }}
            >
              {choices.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.p.name} · {modelLabel(x.m)}
                </option>
              ))}
            </select>
            <textarea
              className={field}
              rows={4}
              maxLength={8000}
              placeholder={
                spec.kind === "audio"
                  ? english
                    ? "Text to read aloud"
                    : "输入朗读原文"
                  : english
                    ? "Describe what to generate"
                    : "描述生成要求"
              }
              value={prompt}
              onChange={(e) => write(e.target.value)}
            />
            <Options
              options={spec.options}
              params={params}
              change={(values) => update({ id: selected.id, values })}
            />
            {sources.length > spec.maxImages ? (
              <span>
                {english ? "Max image references" : "最多参考图"} {spec.maxImages}
              </span>
            ) : (
              <small className="sky:break-all sky:text-secondary">
                {english ? "Text and images will be sent to" : "文本和参考图将发送至"}{" "}
                {selected.p.base}
              </small>
            )}
            <button
              type="button"
              className={btn}
              disabled={busy || !prompt.trim() || sources.length > spec.maxImages}
              onClick={start}
            >
              {english ? "Generate" : "开始生成"}
            </button>
          </>
        ) : (
          !providers.isLoading &&
          (english ? "Open Providers to enable a model." : "请在供应商设置中启用模型。")
        )}
        {error && <span role="alert">{error}</span>}
      </section>
    </div>
  );
}
