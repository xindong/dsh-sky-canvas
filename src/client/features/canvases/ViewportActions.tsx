import { Focus, LayoutGrid } from "lucide-react";
import { type RefObject, useLayoutEffect, useState } from "react";
import { useT } from "../../i18n/index.ts";
import type { ReadyBoard } from "./BoardSurface.tsx";

export function ViewportActions({
  engine,
  toolbar,
  button,
}: {
  engine?: ReadyBoard;
  toolbar: RefObject<HTMLElement | null>;
  button: string;
}) {
  const t = useT();
  const [width, setWidth] = useState(66);
  useLayoutEffect(() => {
    const nav = toolbar.current;
    const frame = nav?.parentElement;
    if (!nav || !frame) return;
    const measure = () => {
      const inset = Number.parseFloat(getComputedStyle(frame).getPropertyValue("--panel-inset"));
      const space = nav.getBoundingClientRect().left - frame.getBoundingClientRect().left;
      setWidth(Math.max(0, Math.floor(space - inset - 8)));
    };
    const resize = new ResizeObserver(measure);
    resize.observe(frame);
    resize.observe(nav);
    measure();
    return () => resize.disconnect();
  }, [toolbar]);
  const actions = [
    {
      label: t("ctx.tidy"),
      short: t("toolbar.tidyShort"),
      icon: LayoutGrid,
      run: engine?.commands.tidy,
    },
    { label: t("ctx.fit"), short: t("toolbar.fitShort"), icon: Focus, run: engine?.commands.fit },
  ];
  return (
    <div
      data-sky-viewport-actions
      style={{ width }}
      className="sky:pointer-events-none sky:@container sky:absolute sky:top-[var(--panel-inset)] sky:left-[var(--panel-inset)] sky:z-10"
    >
      <div className="sky:pointer-events-auto sky:inline-flex sky:h-[var(--panel-header-height)] sky:items-center sky:gap-0.5 sky:rounded-lg sky:border-[0.5px] sky:border-border sky:bg-surface/90 sky:p-1 sky:shadow-md sky:backdrop-blur-xl">
        {actions.map(({ label, short, icon: Icon, run }) => (
          <button
            key={label}
            type="button"
            title={label}
            aria-label={label}
            className={`${button} sky:whitespace-nowrap sky:@max-[94px]:w-7 sky:@max-[94px]:p-0`}
            disabled={!run}
            onClick={run}
          >
            <Icon
              size={14}
              strokeWidth={1.75}
              aria-hidden="true"
              className="sky:shrink-0 sky:@min-[94px]:@max-[154px]:hidden"
            />
            <span className="sky:hidden sky:text-xs sky:@min-[94px]:block sky:@min-[220px]:hidden">
              {short}
            </span>
            <span className="sky:hidden sky:text-xs sky:@min-[220px]:block">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
