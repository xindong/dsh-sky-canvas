import { Check, ChevronDown } from "lucide-react";
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";

type Props = {
  label: string;
  value: string;
  choices: readonly string[];
  names?: readonly string[];
  onChange: (value: string) => void;
};

// Keep the custom list above scrolling forms without losing the workbench theme.
function position(button: HTMLButtonElement, menu: HTMLDivElement) {
  const rect = button.getBoundingClientRect();
  const below = innerHeight - rect.bottom - 12;
  const above = rect.top - 12;
  const up = below < Math.min(240, menu.scrollHeight + 2) && above > below;
  const width = Math.min(innerWidth - 16, Math.max(rect.width, 152));
  Object.assign(menu.style, {
    width: width + "px",
    left: Math.max(8, Math.min(rect.left, innerWidth - width - 8)) + "px",
    maxHeight: Math.min(240, up ? above : below) + "px",
    top: up ? "auto" : rect.bottom + 4 + "px",
    bottom: up ? innerHeight - rect.top + 4 + "px" : "auto",
  });
}

export function Select({ label, value, choices, names = choices, onChange }: Props) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const selected = choices.indexOf(value);
  const [cursor, highlight] = useState<number | null>(null);
  const open = cursor !== null;
  const active = Math.min(cursor ?? selected, choices.length - 1);
  const close = () => highlight(null);
  useLayoutEffect(() => {
    const trigger = button.current,
      list = menu.current;
    if (!open || !trigger || !list) return;
    list.showPopover();
    position(trigger, list);
    const dismiss = (event: Event) => {
      if (
        event.target instanceof Node &&
        (list.contains(event.target) || trigger.contains(event.target))
      )
        return;
      highlight(null);
    };
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      list.hidePopover();
    };
  }, [open]);
  useLayoutEffect(() => {
    if (open) menu.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);
  function pick(index: number) {
    close();
    button.current?.focus({ preventScroll: true });
    if (choices[index] !== undefined && index !== selected) onChange(choices[index]);
  }
  function key(event: KeyboardEvent<HTMLButtonElement>) {
    const k = event.key;
    if (k === "Tab") {
      close();
      return;
    }
    if (k === "Escape" && open) close();
    else if (k === "Enter" || k === " ") open ? pick(active) : highlight(selected);
    else if (k === "ArrowDown" || k === "ArrowUp")
      highlight(
        open
          ? Math.min(choices.length - 1, Math.max(0, active + (k === "ArrowDown" ? 1 : -1)))
          : selected,
      );
    else if (k === "Home") highlight(0);
    else if (k === "End") highlight(choices.length - 1);
    else if (k.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      for (let i = 1; i <= names.length; i++) {
        const next = (active + i) % names.length;
        if (names[next].toLowerCase().startsWith(k.toLowerCase())) {
          highlight(next);
          break;
        }
      }
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? id : undefined}
        aria-activedescendant={open ? id + "-" + active : undefined}
        onClick={() => (open ? close() : highlight(selected))}
        onKeyDown={key}
        className="sky:flex sky:items-center sky:justify-between sky:gap-2 sky:w-full sky:min-w-0 sky:shrink-0 sky:h-9 sky:rounded-md sky:border sky:border-border sky:bg-surface sky:pl-2.5 sky:pr-3 sky:text-[13px] sky:text-foreground sky:font-normal sky:cursor-pointer sky:transition-colors sky:hover:border-secondary sky:focus-visible:outline-2 sky:focus-visible:outline-primary sky:aria-expanded:border-primary sky:aria-expanded:ring-2 sky:aria-expanded:ring-primary/15"
      >
        <span className="sky:truncate">{names[selected]}</span>
        <ChevronDown
          aria-hidden
          size={15}
          className={
            "sky:shrink-0 sky:transition-transform " +
            (open ? "sky:rotate-180 sky:text-primary" : "sky:text-secondary")
          }
        />
      </button>
      {open && (
        <div
          popover="manual"
          ref={menu}
          id={id}
          role="listbox"
          aria-label={label}
          className="sky:fixed sky:inset-auto sky:m-0 sky:box-border sky:rounded-lg sky:border sky:border-border sky:bg-surface sky:p-1 sky:shadow-lg sky:overflow-y-auto sky:overscroll-contain sky:text-foreground"
        >
          {choices.map((item, i) => (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              key={item}
              id={id + "-" + i}
              aria-selected={i === selected}
              data-active={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onPointerMove={() => highlight(i)}
              onClick={() => pick(i)}
              className="sky:flex sky:w-full sky:items-center sky:justify-between sky:gap-1.5 sky:rounded-md sky:bg-transparent sky:border-0 sky:px-2 sky:py-2 sky:text-[13px] sky:text-left sky:text-foreground sky:cursor-pointer sky:data-[active=true]:bg-muted sky:aria-selected:text-primary sky:aria-selected:font-medium"
            >
              <span className="sky:min-w-0 sky:break-words">{names[i]}</span>
              {i === selected && <Check size={14} aria-hidden className="sky:shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
