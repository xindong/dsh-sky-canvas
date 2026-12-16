import type { InputState } from "@deepseek-ai/dsh-client-ui-conversation/client";
import type { PropsRuntime } from "@deepseek-ai/dsh-client-ui-slots/client";
import { X } from "lucide-react";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../i18n/index.ts";
import { ChatOutlet } from "./outlet.ts";
import { readPlaybookQuotes } from "./playbookQuote.ts";

const hidden = "data-sky-playbook-quote";
type Quote = ReturnType<typeof readPlaybookQuotes>[number];

type Props = PropsRuntime<"conversation.input.overlay">;

export function PlaybookTags({ sessionId, useInput }: Props) {
  const outlet = useContext(ChatOutlet);
  return outlet ? <PlaybookTagRow key={sessionId} useInput={useInput} /> : null;
}

/** Display native draft quotes inside the card, outside its contenteditable. */
function PlaybookTagRow({ useInput }: Pick<Props, "useInput">) {
  const canEdit = useInput((input: InputState) => input.phase === "plain");
  const anchor = useRef<HTMLSpanElement>(null);
  const [mount, setMount] = useState<HTMLDivElement>();
  const [tags, setTags] = useState<Quote[]>([]);

  useLayoutEffect(() => {
    const card = anchor.current?.closest<HTMLElement>("[data-composer-card]");
    const scroll = card?.querySelector(":scope > [data-input-scroll]");
    if (!card || !scroll) return;
    // Keep host popovers in their absolute overlay and put this row in the card's layout.
    const container = document.createElement("div");
    container.hidden = true;
    card.insertBefore(container, scroll);
    setMount(container);
    let displayed: Quote[] = [];
    const sync = () => {
      const quotes = readPlaybookQuotes(card);
      if (
        quotes.length === displayed.length &&
        quotes.every(
          ({ quote, name, remove }, index) =>
            quote === displayed[index]?.quote &&
            name === displayed[index]?.name &&
            remove === displayed[index]?.remove,
        )
      )
        return;
      for (const { quote } of displayed) quote.removeAttribute(hidden);
      for (const { quote } of quotes) {
        quote.setAttribute(hidden, "");
      }
      container.hidden = quotes.length === 0;
      displayed = quotes;
      setTags(quotes);
    };
    const observer = new MutationObserver(sync);
    observer.observe(card, { childList: true, subtree: true, characterData: true });
    sync();
    return () => {
      observer.disconnect();
      container.remove();
      for (const { quote } of displayed) quote.removeAttribute(hidden);
    };
  }, []);

  return (
    <>
      <span ref={anchor} hidden />
      {mount && createPortal(<ScrollableTags tags={tags} canEdit={canEdit} />, mount)}
    </>
  );
}

function ScrollableTags({ tags, canEdit }: { tags: Quote[]; canEdit: boolean }) {
  const t = useT();
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const groups = new Map<string, HTMLButtonElement[]>();
  for (const { name, remove } of tags) {
    const buttons = groups.get(name);
    if (buttons) buttons.push(remove);
    else groups.set(name, [remove]);
  }

  useLayoutEffect(() => {
    const list = viewport.current;
    const content = track.current;
    if (!list || !content) return;
    const update = () => {
      const start = list.scrollLeft > 1;
      const end = list.scrollWidth - list.clientWidth - list.scrollLeft > 1;
      setEdges((previous) =>
        previous.start === start && previous.end === end ? previous : { start, end },
      );
    };
    const scrollWithWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.deltaX || !event.deltaY) return;
      const before = list.scrollLeft;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? list.clientWidth : 1;
      list.scrollLeft += event.deltaY * unit;
      if (list.scrollLeft !== before) event.preventDefault();
    };
    const observer = new ResizeObserver(update);
    observer.observe(list);
    observer.observe(content);
    list.addEventListener("scroll", update, { passive: true });
    list.addEventListener("wheel", scrollWithWheel, { passive: false });
    update();
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", update);
      list.removeEventListener("wheel", scrollWithWheel);
    };
  }, []);

  const fade = `linear-gradient(to right, ${edges.start ? "transparent" : "black"}, black ${edges.start ? "14px" : "0px"}, black calc(100% - ${edges.end ? "14px" : "0px"}), ${edges.end ? "transparent" : "black"})`;
  return (
    <div
      ref={viewport}
      data-sky-playbook-scroll
      className="sky:-mb-2 sky:overflow-x-auto sky:overflow-y-hidden sky:[scrollbar-width:none] sky:[&::-webkit-scrollbar]:hidden"
      style={{ maskImage: fade }}
    >
      <div
        ref={track}
        className="sky:flex sky:w-max sky:min-w-full sky:items-center sky:gap-1.5 sky:pl-3.5 sky:pr-3"
      >
        {[...groups].map(([name, buttons]) => (
          <span
            key={name}
            data-sky-playbook-tag
            className="sky:inline-flex sky:h-6 sky:max-w-56 sky:shrink-0 sky:items-center sky:gap-1 sky:rounded-md sky:bg-muted sky:pl-2 sky:pr-1 sky:text-xs sky:text-foreground"
            title={name}
          >
            <span className="sky:truncate">{name}</span>
            <button
              type="button"
              disabled={!canEdit}
              aria-label={t("composer.removePlaybook", { name })}
              onClick={() => {
                for (const remove of buttons) remove.click();
              }}
              className="sky:grid sky:size-4 sky:shrink-0 sky:cursor-pointer sky:place-items-center sky:rounded-sm sky:border-0 sky:bg-transparent sky:p-0 sky:text-secondary sky:hover:text-foreground sky:disabled:opacity-40"
            >
              <X size={12} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}
