import { Plus, ScrollText, X } from "lucide-react";
import { useState } from "react";
import { cleanPlaybookIds } from "../../../shared/playbooks/step-prompt.ts";
import { btn, en, field } from "../generation/common.ts";
import { usePlaybook, usePlaybooks } from "../playbooks/queries.ts";

function PlaybookChip({
  id,
  disabled,
  onRemove,
}: {
  id: string;
  disabled?: boolean;
  onRemove: () => void;
}) {
  const item = usePlaybook(id);
  const label = item.data?.name || id;
  return (
    <span
      data-playbook-chip={id}
      className="sky:inline-flex sky:max-w-44 sky:items-center sky:gap-1 sky:rounded-md sky:border sky:border-border sky:bg-muted/60 sky:px-1.5 sky:py-0.5 sky:text-[11px] sky:text-foreground"
      title={label}
    >
      <ScrollText size={11} className="sky:shrink-0 sky:text-secondary" />
      <span className="sky:truncate">{label}</span>
      {!disabled && (
        <button
          type="button"
          aria-label={(en() ? "Remove playbook " : "移除秘籍 ") + label}
          className="sky:grid sky:size-3.5 sky:place-items-center sky:rounded sky:border-0 sky:bg-transparent sky:p-0 sky:text-secondary sky:cursor-pointer sky:hover:text-foreground"
          onClick={onRemove}
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
}

export function PlaybookPicker({
  value,
  disabled,
  onChange,
}: {
  value?: unknown;
  disabled?: boolean;
  onChange: (next: string[]) => void;
}) {
  const english = en();
  const ids = cleanPlaybookIds(value);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const list = usePlaybooks(query, 1, open && !disabled);
  const choices = (list.data?.items ?? []).filter((item) => !ids.includes(item.id)).slice(0, 8);

  return (
    <div className="sky:relative sky:flex sky:flex-wrap sky:items-center sky:gap-1">
      {ids.map((id) => (
        <PlaybookChip
          key={id}
          id={id}
          disabled={disabled}
          onRemove={() => onChange(ids.filter((item) => item !== id))}
        />
      ))}
      {!disabled && ids.length < 8 && (
        <button
          type="button"
          data-playbook-add
          className={btn + " sky:inline-flex sky:items-center sky:gap-1 sky:px-1.5 sky:py-0.5"}
          onClick={() => setOpen((prev) => !prev)}
        >
          <Plus size={11} />
          {english ? "Playbook" : "秘籍"}
        </button>
      )}
      {open && !disabled && (
        <div
          data-playbook-menu
          className="sky:z-30 sky:mt-1 sky:flex sky:w-full sky:flex-col sky:gap-1 sky:rounded-lg sky:border sky:border-border sky:bg-surface sky:p-1.5 sky:shadow-md"
        >
          <div className="sky:flex sky:items-center sky:gap-1">
            <input
              className={field + " sky:flex-1"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={english ? "Search playbooks…" : "搜索秘籍…"}
            />
            <button type="button" className={btn} onClick={() => setOpen(false)}>
              <X size={12} />
            </button>
          </div>
          <div className="sky:max-h-40 sky:overflow-auto">
            {choices.length ? (
              choices.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onChange([...ids, item.id]);
                    setOpen(false);
                    setQuery("");
                  }}
                  className="sky:flex sky:w-full sky:items-center sky:gap-1.5 sky:rounded sky:border-0 sky:bg-transparent sky:px-1.5 sky:py-1 sky:text-left sky:text-xs sky:text-foreground sky:cursor-pointer sky:hover:bg-muted"
                >
                  <ScrollText size={12} className="sky:shrink-0 sky:text-secondary" />
                  <span className="sky:truncate">{item.name}</span>
                </button>
              ))
            ) : (
              <p className="sky:m-0 sky:px-1.5 sky:py-1 sky:text-secondary">
                {english ? "No matching playbooks" : "没有可选秘籍"}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
