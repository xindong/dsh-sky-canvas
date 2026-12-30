import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import type { ReadyBoard } from "./BoardSurface.tsx";
import { type LinkMenu, useLinkDrop } from "./linkMenu.ts";
import { type BusyMenuState, buildMenuItems } from "./menuItems.ts";
import { pop } from "./motion.ts";
import { type Menu, useMenuTriggers } from "./useMenuTriggers.ts";

export function ContextMenu({
  engine,
  busy,
  previewStep,
}: {
  engine?: ReadyBoard;
  busy?: BusyMenuState;
  previewStep: (id: string, mode?: "only" | "downstream") => void;
}) {
  const t = useT();
  const [menu, setMenu] = useState<Menu>();
  useLinkDrop(engine, setMenu as (menu: LinkMenu) => void);
  const ref = useRef<HTMLDivElement>(null);
  useMenuTriggers(engine, setMenu);
  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setMenu(undefined);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setMenu(undefined);
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [menu]);
  const actions = buildMenuItems(engine, menu, t, previewStep, busy);
  return (
    <AnimatePresence>
      {menu && engine && (
        <motion.div
          {...pop(-4)}
          ref={ref}
          role="menu"
          style={{
            left: Math.max(8, menu.x),
            top: Math.max(8, menu.y),
            transformOrigin: "top left",
          }}
          className="sky:fixed sky:max-h-[90vh] sky:overflow-auto sky:z-50 sky:w-52 sky:p-[3px] sky:bg-surface sky:border-[0.5px] sky:border-border sky:rounded-lg sky:shadow-lg sky:backdrop-blur-xl"
          onContextMenu={(event) => event.preventDefault()}
        >
          {actions.map(({ label, icon: Icon, run, shortcut, disabled }) => (
            <button
              type="button"
              key={label}
              role="menuitem"
              disabled={disabled}
              className="sky:flex sky:w-full sky:items-center sky:gap-2 sky:h-[30px] sky:px-2 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-xs sky:text-foreground sky:cursor-pointer sky:enabled:hover:bg-muted sky:disabled:opacity-40 sky:disabled:cursor-default"
              onClick={() => {
                if (disabled) return;
                setMenu(undefined);
                void run();
              }}
            >
              <Icon size={14} />
              <span>{label}</span>
              <span className="sky:ml-auto sky:text-tertiary sky:text-[10px]">{shortcut}</span>
            </button>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
