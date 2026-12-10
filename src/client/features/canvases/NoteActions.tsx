// Source: Cindy sky-canvas ui/SelectionActions.tsx note branch (MIT); DSH tokens for swatches.
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Minus,
  Pencil,
  Plus,
  StickyNote,
  Type,
} from "lucide-react";
import type { PixiBoard } from "pixiboardjs";
import { layoutTextNode, TEXT_NOTE_TONES, type TextNodeTone } from "pixiboardjs";
import type { JsonValue } from "pixiboardjs/core";
import { useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { useT } from "../../i18n/index.ts";
import { actionButton } from "../previews/controls/action-style.ts";
import { toneTokens } from "./board/theme.ts";
import { stepFont } from "./note-style.ts";
import { placeAbove } from "./placeAbove.ts";

const sep = "sky:mx-[3px] sky:h-3.5 sky:w-px sky:bg-border";
export function NoteActions({
  board,
  host,
  edit,
}: {
  board: PixiBoard;
  host: HTMLElement;
  edit: (id: string) => void;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [, render] = useReducer((value: number) => value + 1, 0);
  const ids = board.selection.get();
  const node = ids.length === 1 ? board.nodes.get(ids[0]) : undefined;
  const place = () => placeAbove(ref.current, board, node, host);
  useLayoutEffect(place);
  useEffect(() => {
    const off = ["selection:change", "change", "viewport:change"].map((name) =>
      (board.on as (name: string, fn: () => void) => () => void)(name, render),
    );
    return () => {
      for (const dispose of off) dispose();
    };
  }, [board]);
  if (!node || node.type !== "text") return null;
  const layout = layoutTextNode(
    (node.props ?? {}) as Record<string, unknown>,
    { width: node.width, height: node.height },
    { fallbackName: node.name },
  );
  const note = layout.variant === "note";
  const update = (patch: Record<string, JsonValue>) =>
    board.transaction(
      "Note style",
      () =>
        board.nodes.update(node.id, {
          props: { ...(node.props as Record<string, JsonValue>), ...patch } as Record<
            string,
            JsonValue
          >,
        }),
      { origin: "ui" },
    );
  const active = (on: boolean) => (on ? "sky:bg-muted sky:text-foreground" : "");
  return (
    <div
      ref={ref}
      data-selection-actions
      role="toolbar"
      aria-label={t("note.label")}
      className="sky:absolute sky:z-12 sky:flex sky:items-center sky:gap-px sky:h-7 sky:px-[2px] sky:-translate-x-1/2 sky:text-secondary sky:bg-surface/90 sky:backdrop-blur-xl sky:border-[0.5px] sky:border-border sky:rounded-[7px] sky:shadow-sm sky:pointer-events-auto"
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onWheel={(event) => {
        event.preventDefault();
        host.dispatchEvent(
          new WheelEvent("wheel", {
            bubbles: true,
            cancelable: true,
            clientX: event.clientX,
            clientY: event.clientY,
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            deltaMode: event.deltaMode,
            ctrlKey: event.ctrlKey,
            metaKey: event.metaKey,
          }),
        );
      }}
    >
      {TEXT_NOTE_TONES.map((tone) => (
        <button
          key={tone}
          type="button"
          title={t(`tone.${tone}`)}
          aria-label={t(`tone.${tone}`)}
          aria-pressed={note && layout.tone === tone}
          onClick={() => update({ tone })}
          className="sky:grid sky:size-6 sky:place-items-center sky:border-0 sky:bg-transparent sky:cursor-pointer sky:p-0"
        >
          <span
            className={`sky:size-3.5 sky:rounded-full sky:border sky:border-border ${note && layout.tone === tone ? "sky:outline sky:outline-2 sky:outline-primary sky:outline-offset-1" : ""}`}
            style={{ background: `var(${toneTokens[tone]})` }}
          />
        </button>
      ))}
      <span className={sep} aria-hidden />
      <button
        type="button"
        title={t("note.note")}
        aria-label={t("note.note")}
        className={`${actionButton} ${active(note)}`}
        onClick={() => update({ variant: "note" })}
      >
        <StickyNote size={13} />
      </button>
      <button
        type="button"
        title={t("note.plain")}
        aria-label={t("note.plain")}
        className={`${actionButton} ${active(!note)}`}
        onClick={() => update({ variant: "plain" })}
      >
        <Type size={13} />
      </button>
      <span className={sep} aria-hidden />
      {note && (
        <button
          type="button"
          title={t("note.autoFit")}
          aria-label={t("note.autoFit")}
          className={`${actionButton} sky:w-auto sky:px-1.5 sky:text-[11px] ${active(layout.autoFit)}`}
          onClick={() =>
            update({
              autoFit: !layout.autoFit,
              ...(layout.autoFit ? { fontSize: layout.fontSize } : {}),
            })
          }
        >
          {t("note.auto")}
        </button>
      )}
      <button
        type="button"
        title={t("note.smaller")}
        aria-label={t("note.smaller")}
        className={actionButton}
        onClick={() => update({ fontSize: stepFont(layout.fontSize, -1), autoFit: false })}
      >
        <Minus size={12} />
      </button>
      <span className="sky:min-w-6 sky:text-center sky:text-xs sky:tabular-nums">
        {Math.round(layout.fontSize)}
      </span>
      <button
        type="button"
        title={t("note.larger")}
        aria-label={t("note.larger")}
        className={actionButton}
        onClick={() => update({ fontSize: stepFont(layout.fontSize, 1), autoFit: false })}
      >
        <Plus size={12} />
      </button>
      <span className={sep} aria-hidden />
      {(
        [
          ["left", AlignLeft, t("note.alignLeft")],
          ["center", AlignCenter, t("note.alignCenter")],
          ["right", AlignRight, t("note.alignRight")],
        ] as const
      ).map(([align, Icon, label]) => (
        <button
          key={align}
          type="button"
          title={label}
          aria-label={label}
          className={`${actionButton} ${active(layout.align === align)}`}
          onClick={() => update({ align })}
        >
          <Icon size={13} />
        </button>
      ))}
      <span className={sep} aria-hidden />
      <button
        type="button"
        title={t("note.edit")}
        aria-label={t("note.edit")}
        className={actionButton}
        onClick={() => edit(node.id)}
      >
        <Pencil size={13} />
      </button>
    </div>
  );
}
