import { Check, ChevronDown } from "lucide-react";
import { type KeyboardEvent, useId, useLayoutEffect, useRef, useState } from "react";

type Props = {
  label: string;
  value: string;
  choices: readonly string[];
  names?: readonly string[];
  onChange: (value: string) => void;
  /** Splits the list into tabs. */
  tabs?: readonly { key: string; label: string }[];
  group?: (value: string) => string;
  chip?: boolean;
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

export function Select(props: Props) {
  const { label, value, choices: all, names = all, onChange, tabs, group, chip } = props;
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [picked, turn] = useState<string>();
  const tab = group ? (picked ?? group(value)) : "";
  const choices = group ? all.filter((x) => group(x) === tab) : all;
  const name = (item: string) => names[all.indexOf(item)];
  const selected = choices.indexOf(value);
  const [cursor, highlight] = useState<number | null>(null);
  const open = cursor !== null;
  const active = Math.min(cursor ?? selected, choices.length - 1);
  const close = () => highlight(null);
  const show = (index = all.indexOf(value)) => {
    turn(undefined);
    highlight(group ? all.filter((x) => group(x) === group(value)).indexOf(value) : index);
  };
  const flip = (key: string) => {
    turn(key);
    highlight(0);
  };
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
    window.addEventListener("wheel", dismiss, true);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("wheel", dismiss, true);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      list.hidePopover();
    };
  }, [open]);
  useLayoutEffect(() => {
    if (open) document.getElementById(id + "-" + active)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);
  function pick(index: number) {
    close();
    button.current?.focus({ preventScroll: true });
    if (choices[index] !== undefined && choices[index] !== value) onChange(choices[index]);
  }
  function key(event: KeyboardEvent<HTMLButtonElement>) {
    const k = event.key;
    if (k === "Tab") {
      close();
      return;
    }
    if (k === "Escape" && open) close();
    else if (k === "Enter" || k === " ") open ? pick(active) : show();
    else if (k === "ArrowDown" || k === "ArrowUp")
      highlight(
        open
          ? Math.min(choices.length - 1, Math.max(0, active + (k === "ArrowDown" ? 1 : -1)))
          : selected,
      );
    else if (open && tabs && (k === "ArrowLeft" || k === "ArrowRight")) {
      const step = k === "ArrowRight" ? 1 : tabs.length - 1;
      flip(tabs[(tabs.findIndex((t) => t.key === tab) + step) % tabs.length].key);
    } else if (k === "Home") highlight(0);
    else if (k === "End") highlight(choices.length - 1);
    else if (k.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      for (let i = 1; i <= choices.length; i++) {
        const next = (active + i) % choices.length;
        if (name(choices[next]).toLowerCase().startsWith(k.toLowerCase())) {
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
        onClick={() => (open ? close() : show())}
        onKeyDown={key}
        className={
          chip
            ? "sky:flex sky:items-center sky:gap-1 sky:h-7 sky:min-w-0 sky:max-w-[52%] sky:shrink sky:rounded-md sky:border-0 sky:bg-transparent sky:px-2 sky:text-xs sky:font-medium sky:text-secondary sky:cursor-pointer sky:hover:bg-muted sky:hover:text-foreground sky:aria-expanded:bg-muted sky:aria-expanded:text-foreground"
            : "sky:flex sky:items-center sky:justify-between sky:gap-2 sky:w-full sky:min-w-0 sky:shrink-0 sky:h-9 sky:rounded-md sky:border sky:border-border sky:bg-surface sky:pl-2.5 sky:pr-3 sky:text-[13px] sky:text-foreground sky:font-normal sky:cursor-pointer sky:transition-colors sky:hover:border-secondary sky:focus-visible:outline-2 sky:focus-visible:outline-primary sky:aria-expanded:border-primary sky:aria-expanded:ring-2 sky:aria-expanded:ring-primary/15"
        }
      >
        <span className="sky:truncate">{name(value)}</span>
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
          onWheel={(event) => event.stopPropagation()}
          className="sky:fixed sky:inset-auto sky:m-0 sky:box-border sky:rounded-lg sky:border sky:border-border sky:bg-surface sky:p-1 sky:shadow-lg sky:overflow-y-auto sky:overscroll-contain sky:text-foreground"
        >
          {tabs && (
            <div role="tablist" className="sky:flex sky:gap-0.5 sky:pb-1">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  tabIndex={-1}
                  aria-selected={t.key === tab}
                  disabled={!all.some((x) => group?.(x) === t.key)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => flip(t.key)}
                  className="sky:flex-1 sky:h-6 sky:rounded-md sky:border-0 sky:bg-transparent sky:text-xs sky:text-secondary sky:cursor-pointer sky:aria-selected:bg-muted sky:aria-selected:text-foreground sky:disabled:opacity-40 sky:disabled:cursor-default"
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          {choices.map((item, i) => (
            <button
              type="button"
              role="option"
              tabIndex={-1}
              key={item}
              id={id + "-" + i}
              aria-selected={item === value}
              data-active={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onPointerMove={() => highlight(i)}
              onClick={() => pick(i)}
              className="sky:flex sky:w-full sky:items-center sky:justify-between sky:gap-1.5 sky:rounded-md sky:bg-transparent sky:border-0 sky:px-2 sky:py-2 sky:text-[13px] sky:text-left sky:text-foreground sky:cursor-pointer sky:data-[active=true]:bg-muted sky:aria-selected:text-primary sky:aria-selected:font-medium"
            >
              <span className="sky:min-w-0 sky:break-words">{name(item)}</span>
              {item === value && <Check size={14} aria-hidden className="sky:shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
