import { Plus, Trash2 } from "lucide-react";
import { mappingError, type Provider, supported } from "../../../shared/schemas/generation.ts";
import { modelLabel } from "../../../shared/schemas/image-models.ts";
import { Button } from "../../components/ui/button.tsx";
import { en } from "./common.ts";
import { Select } from "./Select.tsx";

type Props = { draft: Provider; set: (p: Provider) => void; field: string };
const columns =
  "sky:grid sky:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_32px] sky:items-center sky:gap-2";

export function ModelMapping({ draft, set, field }: Props) {
  const english = en();
  const builtIn = english ? "Built-in model" : "内置模型";
  const providerId = english ? "Provider model ID" : "供应商模型 ID";
  const remove = english ? "Remove mapping" : "删除映射";
  const { enabled, entries } = draft.mapping ?? { enabled: false, entries: [] };
  const models = supported(draft.protocol);
  const available = models.filter((m) => !entries.some((row) => row.model === m));
  const error = mappingError(draft);
  const update = (next: typeof entries) =>
    set({ ...draft, mapping: { enabled: !!next.length, entries: next } });
  function add() {
    const model = available.find((m) => draft.models.includes(m)) ?? available[0];
    if (model) update([...entries, { model, id: "" }]);
  }
  function toggle() {
    if (!enabled && !entries.length) return add();
    const saved: typeof entries = [];
    for (const row of entries) {
      const mapping = { enabled: true, entries: [...saved, row] };
      if (!error || !mappingError({ protocol: draft.protocol, mapping })) saved.push(row);
    }
    set({ ...draft, mapping: { enabled: !enabled, entries: saved } });
  }
  return (
    <div className="sky:grid sky:gap-2 sky:min-w-0">
      <label className="sky:flex sky:items-center sky:gap-2 sky:cursor-pointer sky:font-medium sky:w-fit">
        <input
          type="checkbox"
          role="switch"
          aria-checked={enabled}
          checked={enabled}
          onChange={toggle}
          className="sky:m-0 sky:cursor-pointer sky:appearance-none sky:relative sky:w-7 sky:h-4 sky:rounded-full sky:bg-secondary sky:checked:bg-primary sky:after:absolute sky:after:top-0.5 sky:after:left-0.5 sky:after:rounded-full sky:after:bg-surface sky:after:size-3 sky:after:transition-transform sky:checked:after:translate-x-3"
        />
        {english ? "Enable mapping" : "开启映射"}
      </label>
      {enabled && (
        <>
          <div className={columns}>
            <span>{builtIn}</span>
            <span>{providerId}</span>
          </div>
          {entries.map((row) => {
            const choices = models.filter((m) => row.model === m || available.includes(m));
            const change = (next: typeof row) =>
              update(entries.map((item) => (item === row ? next : item)));
            return (
              <div className={columns} key={row.model}>
                <Select
                  label={builtIn}
                  choices={choices}
                  names={choices.map(modelLabel)}
                  value={row.model}
                  onChange={(model) => change({ ...row, model })}
                />
                <input
                  className={field}
                  aria-label={providerId}
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={512}
                  placeholder={
                    row.model === "gpt-image-2.6-flare"
                      ? "openai/gpt-image-2.6-flare"
                      : english
                        ? "Full model ID"
                        : "输入完整模型 ID"
                  }
                  value={row.id}
                  onChange={(e) => change({ ...row, id: e.target.value })}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={remove}
                  title={remove}
                  className="sky:size-8 sky:border-0 sky:bg-transparent"
                  onClick={() => update(entries.filter((item) => item !== row))}
                >
                  <Trash2 />
                </Button>
              </div>
            );
          })}
          {error && (
            <span role="status" className="sky:text-secondary">
              {error === "id"
                ? english
                  ? "Enter the full model ID without spaces."
                  : "请填写完整模型 ID，不能包含空格。"
                : english
                  ? "Each model and ID must be unique."
                  : "内置模型和供应商模型 ID 均不能重复。"}
            </span>
          )}
          {!!available.length && (
            <Button size="sm" variant="outline" className="sky:justify-self-start" onClick={add}>
              <Plus />
              {english ? "Add mapping" : "添加映射"}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
