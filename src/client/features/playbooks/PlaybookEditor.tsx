import { useState } from "react";
import { useT } from "../../i18n/index.ts";
import type { PlaybookDraft } from "./queries.ts";

const field =
  "sky:w-full sky:rounded-[5px] sky:border sky:border-border sky:bg-transparent sky:px-2 sky:py-1.5 sky:text-xs sky:text-foreground sky:outline-none sky:focus:border-primary";
export function PlaybookEditor({
  initial,
  saving,
  onSave,
  onCancel,
}: {
  initial: Required<PlaybookDraft>;
  saving: boolean;
  onSave: (draft: Required<PlaybookDraft>) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [draft, setDraft] = useState(initial);
  const set = (key: keyof PlaybookDraft) => (value: string) => setDraft({ ...draft, [key]: value });
  const row = (label: string, key: keyof PlaybookDraft, rows = 1) => (
    <div className="sky:flex sky:flex-col sky:gap-1 sky:text-xs sky:text-secondary">
      <label htmlFor={`pb-${key}`}>{label}</label>
      {rows > 1 ? (
        <textarea
          rows={rows}
          value={draft[key]}
          className={`${field} sky:resize-y sky:font-mono`}
          onChange={(e) => set(key)(e.target.value)}
        />
      ) : (
        <input
          id={`pb-${key}`}
          value={draft[key]}
          className={field}
          onChange={(e) => set(key)(e.target.value)}
        />
      )}
    </div>
  );
  return (
    <div className="sky:flex sky:flex-col sky:gap-3 sky:p-4 sky:overflow-y-auto">
      {row(t("pb.fieldName"), "name")}
      {row(t("pb.fieldDescription"), "description")}
      {row(t("pb.fieldWhen"), "whenToUse")}
      {row(t("pb.fieldKeywords"), "keywords")}
      {row(t("pb.fieldBody"), "body", 12)}
      <div className="sky:flex sky:justify-end sky:gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="sky:h-7 sky:px-3 sky:rounded-[5px] sky:border-0 sky:bg-transparent sky:text-xs sky:text-foreground sky:cursor-pointer sky:hover:bg-muted"
        >
          {t("pb.cancel")}
        </button>
        <button
          type="button"
          disabled={saving || !draft.name.trim()}
          onClick={() => onSave(draft)}
          className="sky:h-7 sky:px-3 sky:rounded-[5px] sky:border-0 sky:bg-primary sky:text-xs sky:text-primary-foreground sky:cursor-pointer sky:disabled:opacity-40"
        >
          {saving ? t("pb.saving") : t("pb.save")}
        </button>
      </div>
    </div>
  );
}
