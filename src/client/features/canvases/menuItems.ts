import {
  Bot,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  FastForward,
  ImagePlus,
  LayoutGrid,
  type LucideIcon,
  Maximize,
  Pencil,
  Play,
  Ratio,
  Redo2,
  RefreshCw,
  Scissors,
  Sparkles,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  Ungroup,
} from "lucide-react";
import type { Translate } from "../../i18n/index.ts";
import { downloadAsset } from "../assets/download.ts";
import { useAssetPanel } from "../assets/state.ts";
import { en } from "../generation/common.ts";
import { createGenerationNode } from "../generation/create.ts";
import { generateAction } from "../generation/menu.ts";
import { effectiveMediaKind } from "../previews/controls/media-utils.ts";
import { addLlmNode, addStep, flowMenu, stepActions } from "../workflows/author.ts";
import { duplicateInFrame, duplicateOutOfFrame, ungroupFrame } from "../workflows/clipboard.ts";
import { isNodeFlowBusy } from "../workflows/useActiveRuns.ts";
import type { ReadyBoard } from "./BoardSurface.tsx";
import { type LinkMenu, linkActions } from "./linkMenu.ts";
import type { Menu } from "./useMenuTriggers.ts";

export type BusyMenuState = { frames: ReadonlySet<string>; nodes: ReadonlySet<string> };
export type MenuItem = {
  label: string;
  icon: LucideIcon;
  shortcut?: string;
  disabled?: boolean;
  run: () => unknown;
};
const mk =
  (disabled: boolean) =>
  (label: string, icon: LucideIcon, run: () => unknown, shortcut?: string): MenuItem => ({
    label,
    icon,
    ...(shortcut ? { shortcut } : {}),
    ...(disabled ? { disabled: true } : {}),
    run,
  });
const item = mk(false);
const lockAll = (items: MenuItem[], locked: boolean) =>
  locked ? items.map((i) => ({ ...i, disabled: true })) : items;

export function buildMenuItems(
  engine: ReadyBoard | undefined,
  menu: Menu | undefined,
  t: Translate,
  previewStep: (id: string, mode?: "only" | "downstream") => void,
  busy?: BusyMenuState,
): MenuItem[] {
  if (!engine || !menu) return [];
  const english = en();
  const genLabel = english ? "Generate" : "生成";
  const llmLabel = english ? "LLM Reasoning Node" : "LLM 推理节点";
  const canvasId = engine.host.dataset.canvasId;
  const checkBusy = (id?: string) =>
    Boolean(id && busy && isNodeFlowBusy(engine.board, id, busy.frames, busy.nodes));
  if (menu.quick) {
    const frameId = menu.frameId;
    const q = mk(Boolean(frameId && busy?.frames.has(frameId)));
    const importLabels = frameId ? ["Add image", "添加素材"] : ["Import", "导入"];
    const importLabel = importLabels[english ? 0 : 1];
    return [
      q(genLabel, Sparkles, () =>
        frameId
          ? addStep(engine, frameId, "processing", undefined, menu.at)
          : createGenerationNode(engine.board, { at: menu.at }),
      ),
      q(llmLabel, Bot, () => addLlmNode(engine, { at: menu.at, frameId })),
      q(
        t("ctx.newNote"),
        StickyNote,
        () => engine.commands.addNote(menu.at, undefined, frameId),
        "N",
      ),
      q(importLabel, ImagePlus, () => useAssetPanel.setState({ open: true, frameId, canvasId })),
    ];
  }
  if (menu.linkFrom) {
    const linkFrom = menu.linkFrom;
    const source = engine.board.nodes.get(linkFrom);
    if (source?.parentId)
      return lockAll(
        stepActions(engine, source.parentId, source.id, menu.at),
        checkBusy(source.id),
      );
    const canText = !source || source.type === "text" || source.type === "llm";
    const canGen = canText || effectiveMediaKind(source) === "image";
    return [
      ...(canGen
        ? [
            item(genLabel, Sparkles, () =>
              createGenerationNode(engine.board, { at: menu.at, sources: [linkFrom] }),
            ),
          ]
        : []),
      ...(canText
        ? [item(llmLabel, Bot, () => addLlmNode(engine, { at: menu.at, linkFrom }))]
        : []),
      ...linkActions(engine, menu as LinkMenu, t),
    ];
  }
  const node = menu.nodeId ? engine.board.nodes.get(menu.nodeId) : undefined;
  const locked = checkBusy(node?.id);
  const selMut = mk(locked || engine.board.selection.get().some(checkBusy));
  const mut = mk(locked);
  const props = (node?.props ?? {}) as Record<string, unknown>;
  const primaryId = node?.assetRefs?.primary?.assetId;
  const actions: MenuItem[] = node
    ? [
        mut(node.type === "text" ? t("ctx.editText") : t("ctx.rename"), Pencil, () =>
          node.type === "text" ? engine.editor.open(node.id) : engine.rename(node.id),
        ),
        ...(node.parentId
          ? [
              mut(
                english ? "Copy Node" : "复制节点",
                CopyPlus,
                () => duplicateInFrame(engine.board, node.id),
                "⌘D",
              ),
              item(english ? "Copy Outside Flow" : "复制到创作流外", ExternalLink, () =>
                duplicateOutOfFrame(engine.board, node.id),
              ),
            ]
          : [
              item(t("ctx.copy"), Copy, engine.commands.copy, "⌘C"),
              selMut(t("ctx.cut"), Scissors, engine.commands.cut, "⌘X"),
              item(t("ctx.duplicate"), CopyPlus, () => engine.commands.duplicate(), "⌘D"),
            ]),
        item(t("ctx.copyName"), Type, () => navigator.clipboard.writeText(node.name ?? node.id)),
        ...(node.type === "frame"
          ? [
              mut(t("ctx.tidy"), LayoutGrid, () => engine.commands.tidy(node.id)),
              mut(english ? "Ungroup" : "解组", Ungroup, () => ungroupFrame(engine.board, node.id)),
            ]
          : []),
        ...(primaryId
          ? [
              item(t("ctx.download"), Download, () =>
                downloadAsset(
                  primaryId,
                  (typeof props.name === "string" && props.name) || node.name || undefined,
                ),
              ),
            ]
          : []),
        ...(Number(props.intrinsicWidth) > 0
          ? [mut(t("ctx.restoreRatio"), Ratio, () => engine.commands.restoreRatio(node.id))]
          : []),
        selMut(t("ctx.delete"), Trash2, engine.commands.remove, "⌫"),
      ]
    : [
        item(llmLabel, Bot, () => addLlmNode(engine, { at: menu.at })),
        item(t("ctx.newNote"), StickyNote, () => engine.commands.addNote(menu.at), "N"),
        ...(engine.commands.canPaste()
          ? [item(t("ctx.paste"), ClipboardPaste, engine.commands.paste, "⌘V")]
          : []),
        item(t("ctx.undo"), Undo2, engine.commands.undo, "⌘Z"),
        item(t("ctx.redo"), Redo2, engine.commands.redo, "⇧⌘Z"),
        item(t("ctx.tidy"), LayoutGrid, () => engine.commands.tidy()),
        item(t("ctx.fit"), Maximize, engine.commands.fit, "Home"),
        ...(engine.refresh ? [item(t("ctx.reload"), RefreshCw, () => engine.refresh?.())] : []),
      ];
  const options = flowMenu(engine, menu);
  if (!node?.parentId) actions.unshift(...generateAction(engine, menu));
  if (options) actions.unshift(...lockAll(options, engine.board.selection.get().some(checkBusy)));
  if (node?.type === "processing" || node?.type === "llm")
    actions.unshift(
      mut(english ? "Run This Step" : "仅运行此节点", Play, () => previewStep(node.id, "only")),
      mut(english ? "Run Downstream From Here" : "从此节点向下游执行", FastForward, () =>
        previewStep(node.id, "downstream"),
      ),
    );
  return actions;
}
