import {
  ClipboardPaste,
  Copy,
  CopyPlus,
  Download,
  LayoutGrid,
  Maximize,
  Pencil,
  Ratio,
  Redo2,
  RefreshCw,
  Scissors,
  StickyNote,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { generateAction } from "../generation/menu.ts";
import type { ReadyBoard } from "./BoardSurface.tsx";
import { hitNode } from "./board/pointer.ts";
import { type LinkMenu, linkActions, useLinkDrop } from "./linkMenu.ts";
import { pop } from "./motion.ts";

export function ContextMenu({ engine }: { engine?: ReadyBoard }) {
  const t = useT();
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    nodeId?: string;
    at: { x: number; y: number };
    linkFrom?: string;
  }>();
  useLinkDrop(engine, setMenu as (menu: LinkMenu) => void);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!engine) return;
    const host = document.querySelector<HTMLElement>("[data-sky-board]");
    if (!host) return;
    const open = (event: MouseEvent) => {
      event.preventDefault();
      const rect = host.getBoundingClientRect();
      const at = engine.board.viewport.toWorld({
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      });
      const node = hitNode(engine.board, at);
      if (node && !engine.board.selection.get().includes(node.id))
        engine.board.selection.set([node.id]);
      setMenu({
        x: Math.min(event.clientX, innerWidth - 220),
        y: Math.min(event.clientY, innerHeight - (node ? 340 : 270)),
        nodeId: node?.id,
        at,
      });
    };
    host.addEventListener("contextmenu", open);
    return () => host.removeEventListener("contextmenu", open);
  }, [engine]);
  useEffect(() => {
    if (!menu) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setMenu(undefined);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(undefined);
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", key);
    };
  }, [menu]);
  const node = menu?.nodeId ? engine?.board.nodes.get(menu.nodeId) : undefined;
  const actions =
    !engine || !menu
      ? []
      : menu.linkFrom
        ? linkActions(engine, menu as LinkMenu, t)
        : node
          ? [
              {
                label: node.type === "text" ? t("ctx.editText") : t("ctx.rename"),
                icon: Pencil,
                run: () => {
                  if (node.type === "text") engine.editor.open(node.id);
                  else engine.rename(node.id);
                },
              },
              { label: t("ctx.copy"), icon: Copy, shortcut: "⌘C", run: engine.commands.copy },
              { label: t("ctx.cut"), icon: Scissors, shortcut: "⌘X", run: engine.commands.cut },
              {
                label: t("ctx.duplicate"),
                icon: CopyPlus,
                shortcut: "⌘D",
                run: engine.commands.duplicate,
              },
              {
                label: t("ctx.copyName"),
                icon: Type,
                run: () => navigator.clipboard.writeText(node.name ?? node.id),
              },
              ...(node.assetRefs?.primary
                ? [
                    {
                      label: t("ctx.download"),
                      icon: Download,
                      run: () => {
                        const assetId = node.assetRefs?.primary?.assetId;
                        if (!assetId) return;
                        const link = document.createElement("a");
                        link.href = `/sky-canvas/api/assets/${encodeURIComponent(assetId)}/content`;
                        link.download = node.name ?? "image";
                        link.click();
                      },
                    },
                  ]
                : []),
              ...(Number((node.props as Record<string, unknown> | undefined)?.intrinsicWidth) > 0
                ? [
                    {
                      label: t("ctx.restoreRatio"),
                      icon: Ratio,
                      run: () => engine.commands.restoreRatio(node.id),
                    },
                  ]
                : []),
              { label: t("ctx.delete"), icon: Trash2, shortcut: "⌫", run: engine.commands.remove },
            ]
          : [
              {
                label: t("ctx.newNote"),
                icon: StickyNote,
                shortcut: "N",
                run: () => engine.commands.addNote(menu.at),
              },
              ...(engine.commands.canPaste()
                ? [
                    {
                      label: t("ctx.paste"),
                      icon: ClipboardPaste,
                      shortcut: "⌘V",
                      run: engine.commands.paste,
                    },
                  ]
                : []),
              { label: t("ctx.undo"), icon: Undo2, shortcut: "⌘Z", run: engine.commands.undo },
              { label: t("ctx.redo"), icon: Redo2, shortcut: "⇧⌘Z", run: engine.commands.redo },
              { label: t("ctx.tidy"), icon: LayoutGrid, run: engine.commands.tidy },
              { label: t("ctx.fit"), icon: Maximize, shortcut: "Home", run: engine.commands.fit },
              ...(engine.refresh
                ? [{ label: t("ctx.reload"), icon: RefreshCw, run: () => engine.refresh?.() }]
                : []),
            ];
  if (engine && menu) actions.unshift(...generateAction(engine, menu));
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
          {actions.map(({ label, icon: Icon, run, shortcut }) => (
            <button
              type="button"
              key={label}
              role="menuitem"
              className="sky:flex sky:w-full sky:items-center sky:gap-2 sky:h-[30px] sky:px-2 sky:border-0 sky:rounded-[5px] sky:bg-transparent sky:text-xs sky:text-foreground sky:cursor-pointer sky:hover:bg-muted sky:disabled:opacity-40"
              onClick={() => {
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
