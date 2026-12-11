import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";

import { useConversationTarget } from "../conversations/target.ts";

const COMPOSER_GAP = 12;
const MIN_WIDTH = 216;

export function ChatPanel({ setOutlet }: { setOutlet: (element: HTMLElement | null) => void }) {
  const t = useT();
  const title = useConversationTarget((state) => state.title) || t("host.chat");
  const [collapsed, setCollapsed] = useState(false);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [preferred, setPreferred] = useState<number>();
  const [geometry, setGeometry] = useState({ min: MIN_WIDTH, max: 332, width: 332 });
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    const frame = panel.current;
    const workbench = frame?.closest("section[data-sky-workbench]");
    const conversation = workbench?.querySelector("[data-sky-conversation]");
    if (!frame || !workbench || !conversation) return;
    let composer: Element | null = null;
    const measure = () => {
      const root = workbench.getBoundingClientRect();
      const rect = frame.getBoundingClientRect();
      const input = composer?.getBoundingClientRect();
      const styles = getComputedStyle(workbench);
      const inset = Number.parseFloat(styles.getPropertyValue("--panel-inset"));
      const configured = styles.getPropertyValue("--chat-width").trim();
      const fallback = Number.parseFloat(configured);
      const reserve = configured.endsWith("%") ? (root.width * fallback) / 100 : fallback;
      const max = Math.max(
        1,
        Math.floor(
          input?.width
            ? root.right - inset - COMPOSER_GAP - input.right
            : (Number.isFinite(reserve) ? reserve : 340) - inset,
        ),
      );
      const width = Math.round(rect.width);
      const min = Math.min(MIN_WIDTH, max);
      setGeometry((current) =>
        current.min === min && current.max === max && current.width === width
          ? current
          : { min, max, width },
      );
    };
    const resize = new ResizeObserver(measure);
    const bindComposer = () => {
      const next = conversation.querySelector("[data-composer-card]");
      if (next === composer) return;
      if (composer) resize.unobserve(composer);
      composer = next;
      if (composer) resize.observe(composer);
      measure();
    };
    resize.observe(workbench);
    resize.observe(frame);
    const tree = new MutationObserver(bindComposer);
    tree.observe(conversation, { childList: true, subtree: true });
    bindComposer();
    measure();
    return () => {
      tree.disconnect();
      resize.disconnect();
    };
  }, []);

  const resizeTo = (width: number) =>
    setPreferred(Math.max(geometry.min, Math.min(geometry.max, Math.round(width))));
  const stop = () => {
    drag.current = null;
    setResizing(false);
  };

  return (
    <div
      ref={panel}
      data-sky-chat-panel
      className={`sky:absolute sky:top-[var(--panel-inset)] sky:right-[var(--panel-inset)] sky:z-20 sky:flex sky:w-[calc(var(--chat-width)-var(--panel-inset))] sky:flex-col sky:transition-[height] sky:duration-200 sky:ease-out sky:[[data-reduce-motion]_&]:transition-none sky:rounded-2xl sky:bg-background sky:shadow-[var(--dsw-elevation-soft)] sky:[--dsw-elevation-stroke-color:var(--dsw-alias-border-l2)] ${collapsed ? "sky:h-[var(--panel-header-height)]" : "sky:h-[calc(100%-2*var(--panel-inset))]"}`}
      style={{
        width: preferred,
        maxWidth: geometry.max,
      }}
    >
      <button
        type="button"
        data-sky-chat-toggle
        aria-expanded={!collapsed}
        aria-controls={id}
        title={title}
        onClick={() => setCollapsed(!collapsed)}
        className={`sky:flex sky:h-[var(--panel-header-height)] sky:w-full sky:shrink-0 sky:cursor-pointer sky:items-center sky:justify-between sky:gap-2 sky:border-0 sky:bg-transparent sky:px-3 sky:text-left sky:text-xs sky:font-medium sky:text-foreground sky:hover:bg-muted sky:focus-visible:outline-2 sky:focus-visible:-outline-offset-2 sky:focus-visible:outline-primary ${collapsed ? "sky:rounded-2xl" : "sky:rounded-t-2xl sky:border-b sky:border-solid sky:border-border"}`}
      >
        <span className="sky:min-w-0 sky:truncate">{title}</span>
        <ChevronDown
          size={14}
          aria-hidden="true"
          className={`sky:shrink-0 sky:transition-transform sky:duration-200 sky:[[data-reduce-motion]_&]:transition-none ${collapsed ? "" : "sky:rotate-180"}`}
        />
      </button>
      <aside
        id={id}
        ref={setOutlet}
        data-sky-chat
        inert={collapsed}
        className={`sky:[--dsh-composer-side-clearance:8px] sky:[--dsh-chat-content-width:100%] sky:flex sky:min-h-0 sky:flex-1 sky:flex-col sky:overflow-hidden sky:rounded-b-2xl sky:[&>*]:flex-1 sky:[&>*]:min-h-0 sky:transition-opacity sky:duration-150 sky:[[data-reduce-motion]_&]:transition-none ${collapsed ? "sky:opacity-0" : "sky:opacity-100"}`}
        aria-label={t("host.chat")}
      />
      <hr
        hidden={collapsed}
        data-sky-chat-resize
        data-resizing={resizing || undefined}
        tabIndex={0}
        aria-label={t("host.resizeChat")}
        aria-controls={id}
        aria-orientation="vertical"
        aria-valuemin={geometry.min}
        aria-valuemax={geometry.max}
        aria-valuenow={geometry.width}
        className="sky:absolute sky:inset-y-3 sky:not-hidden:flex sky:-left-2 sky:w-4 sky:touch-none sky:cursor-col-resize sky:select-none sky:items-center sky:justify-center sky:m-0 sky:rounded-full sky:border-0 sky:bg-transparent sky:p-0 sky:focus-visible:outline-2 sky:focus-visible:outline-primary sky:before:pointer-events-none sky:before:h-8 sky:before:w-[3px] sky:before:rounded-full sky:before:bg-border sky:before:ring-2 sky:before:ring-background sky:before:transition-colors sky:hover:before:bg-secondary sky:focus-visible:before:bg-primary sky:data-resizing:before:bg-primary"
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, width: panel.current?.offsetWidth ?? geometry.width };
          setResizing(true);
        }}
        onPointerMove={(event) => {
          if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId))
            resizeTo(drag.current.width + drag.current.x - event.clientX);
        }}
        onLostPointerCapture={stop}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 32 : 8;
          const target =
            event.key === "ArrowLeft"
              ? geometry.width + step
              : event.key === "ArrowRight"
                ? geometry.width - step
                : event.key === "Home"
                  ? geometry.min
                  : event.key === "End"
                    ? geometry.max
                    : undefined;
          if (target === undefined) return;
          event.preventDefault();
          resizeTo(target);
        }}
      />
    </div>
  );
}
