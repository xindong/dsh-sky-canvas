import { ScrollText } from "lucide-react";
import { type KeyboardEvent, type RefObject, useMemo, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { usePlaybooks } from "../playbooks/queries.ts";
import type { Attached } from "./useComposer.ts";

type Range = { query: string; start: number; end: number };
function rangeAt(value: string, start: number | null, end: number | null): Range | null {
  if (start === null || start !== end) return null;
  const match = /(?:^|\s)\/(\S*)$/.exec(value.slice(0, start));
  return match
    ? { query: match[1] ?? "", start: start - (match[1]?.length ?? 0) - 1, end: start }
    : null;
}

/** Typing `/` opens the playbook picker; choosing one attaches it and removes the slash word. */
export function useSlash(
  text: string,
  setText: (value: string) => void,
  input: RefObject<HTMLTextAreaElement | null>,
  attached: Attached[],
  attach: (item: Attached) => void,
  disabled: boolean,
) {
  const [range, setRange] = useState<Range | null>(null);
  const [index, setIndex] = useState(0);
  const open = !disabled && range !== null;
  const list = usePlaybooks(range?.query ?? "", 1, open);
  const items = useMemo(
    () => (list.data?.items ?? []).filter((i) => !attached.some((a) => a.id === i.id)).slice(0, 8),
    [list.data, attached],
  );
  const sync = (el: HTMLTextAreaElement | null) => {
    setRange(el ? rangeAt(el.value, el.selectionStart, el.selectionEnd) : null);
    setIndex(0);
  };
  const dropWord = () => {
    if (!range) return;
    setText(text.slice(0, range.start) + text.slice(range.end));
    requestAnimationFrame(() => input.current?.setSelectionRange(range.start, range.start));
  };
  const choose = (item: { id: string; name: string }) => {
    attach({ id: item.id, name: item.name });
    dropWord();
    setRange(null);
    input.current?.focus();
  };
  /** True when the key was consumed by the picker. */
  const onKey = (e: KeyboardEvent) => {
    if (!open || e.nativeEvent.isComposing) return false;
    const move = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? items.length - 1 : 0;
    if (items.length && move) setIndex((i) => (i + move) % items.length);
    else if (items.length && (e.key === "Enter" || e.key === "Tab"))
      choose(items[index] ?? items[0]!);
    else if (e.key === "Escape") {
      dropWord();
      setRange(null);
    } else return false;
    e.preventDefault();
    return true;
  };
  return { open, items, index, setIndex, sync, choose, onKey, close: () => setRange(null) };
}

export function Picker({ slash }: { slash: ReturnType<typeof useSlash> }) {
  const t = useT();
  if (!slash.open) return null;
  return (
    <div
      role="listbox"
      aria-label={t("composer.pickPlaybook")}
      className="sky:absolute sky:bottom-full sky:left-0 sky:mb-2 sky:w-full sky:max-h-60 sky:overflow-auto sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface sky:p-1 sky:shadow-md"
    >
      {slash.items.length ? (
        slash.items.map((item, i) => (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={i === slash.index}
            onMouseEnter={() => slash.setIndex(i)}
            onMouseDown={(e) => {
              e.preventDefault();
              slash.choose(item);
            }}
            className="sky:flex sky:w-full sky:items-start sky:gap-2 sky:rounded-md sky:border-0 sky:bg-transparent sky:px-2 sky:py-1.5 sky:text-left sky:text-xs sky:text-foreground sky:cursor-pointer sky:aria-selected:bg-muted"
          >
            <ScrollText size={13} className="sky:mt-0.5 sky:shrink-0 sky:text-secondary" />
            <span className="sky:min-w-0">
              <span className="sky:block sky:truncate sky:font-medium">{item.name}</span>
              <span className="sky:block sky:truncate sky:text-secondary">
                {item.description || "—"}
              </span>
            </span>
          </button>
        ))
      ) : (
        <p className="sky:m-0 sky:px-2 sky:py-2 sky:text-xs sky:text-secondary">
          {t("composer.pickEmpty")}
        </p>
      )}
    </div>
  );
}
