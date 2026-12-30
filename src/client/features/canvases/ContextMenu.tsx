import {
  ClipboardPaste,
  Copy,
  CopyPlus,
  Download,
  FastForward,
  LayoutGrid,
  Maximize,
  Pencil,
  Play,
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
import { downloadAsset } from "../assets/download.ts";
import { en } from "../generation/common.ts";
import { generateAction } from "../generation/menu.ts";
import { flowMenu } from "../workflows/author.ts";
import type { ReadyBoard } from "./BoardSurface.tsx";
import { type LinkMenu, linkActions, useLinkDrop } from "./linkMenu.ts";
import { pop } from "./motion.ts";
import { useMenuTriggers } from "./useMenuTriggers.ts";

export function ContextMenu({
  engine,
  previewStep,
}: {
  engine?: ReadyBoard;
  previewStep: (id: string, mode?: "only" | "downstream") => void;
}) {
  const t = useT();
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    nodeId?: string;
    at: { x: number; y: number };
    linkFrom?: string;
    quick?: boolean;
  }>();
  useLinkDrop(engine, setMenu as (menu: LinkMenu) => void);
  const ref = useRef<HTMLDivElement>(null);
  useMenuTriggers(engine, setMenu);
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
                        const id = node.assetRefs?.primary?.assetId;
                        if (id) downloadAsset(id, node.name ?? undefined);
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
  // Double-clicking blank canvas offers only the two creation actions, like Cindy.
  if (menu?.quick) actions.splice(1);
  if (engine && menu) {
    const options = flowMenu(engine, menu);
    if (menu.linkFrom && options) actions.splice(0);
    if (!node?.parentId && !(menu.linkFrom && options))
      actions.unshift(...generateAction(engine, menu));
    if (options) actions.unshift(...options);
    if (!menu.linkFrom && (node?.type === "processing" || node?.type === "llm"))
      actions.unshift(
        {
          label: en() ? "Run This Step" : "仅运行此节点",
          icon: Play,
          run: () => previewStep(node.id, "only"),
        },
        {
          label: en() ? "Run Downstream From Here" : "从此节点向下游执行",
          icon: FastForward,
          run: () => previewStep(node.id, "downstream"),
        },
      );
  }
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
