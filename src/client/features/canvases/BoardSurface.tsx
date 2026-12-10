import { type RefObject, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { useImportFiles } from "../previews/import.ts";
import { type BoardEngine, createEngine } from "./board/engine.ts";
import { listenPaste } from "./board/paste.ts";
import { settleImported } from "./board/reflow.ts";
import { syncBoard } from "./board/sync.ts";
import { DropHint } from "./DropHint.tsx";
import { useFeedback } from "./feedback.ts";
import { lockedImport } from "./lockedImport.ts";
import { useCanvasState } from "./state.ts";
import { useAgentImportLock } from "./useAgentImportLock.ts";

export type ImportFiles = (files: File[], at?: { x: number; y: number }) => Promise<string[]>;
export type ReadyBoard = BoardEngine & {
  save: () => Promise<void>;
  refresh: (force?: boolean) => Promise<void>;
  importFiles: ImportFiles;
  /** Lay out, select and reveal the nodes an import or asset placement just added. */
  arrange: (ids: string[], at?: { x: number; y: number }) => void;
};

export function BoardSurface({
  canvasId,
  inputRef,
  onReady,
}: {
  canvasId?: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onReady: (engine: ReadyBoard | undefined) => void;
}) {
  const t = useT();
  const surface = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const upload = useImportFiles(canvasId);
  const operation = useFeedback((state) => state.operation);
  const importingRef = useRef(false);
  const prepare = useRef<(() => Promise<void>) | undefined>(undefined);
  const refresh = useRef<((force?: boolean) => Promise<void>) | undefined>(undefined);
  const arrangeRef = useRef<(ids: string[], at?: { x: number; y: number }) => void>(() => {});
  useAgentImportLock(canvasId, () => void refresh.current?.());
  useEffect(() => {
    if (!canvasId || !surface.current || !overlay.current || !text.current) return;
    const host = surface.current;
    host.dataset.phase = "starting";
    const overlayHost = overlay.current;
    const textHost = text.current;
    let disposed = false;
    let engine: BoardEngine | undefined;
    let sync: Awaited<ReturnType<typeof syncBoard>> | undefined;
    let off = () => {};
    let offPaste = () => {};
    setError("");
    const initialized = (async () => {
      engine = await createEngine(host, overlayHost, textHost);
      if (disposed) return;
      sync = await syncBoard(engine.board, canvasId, (text) => {
        if (!disposed) setError(text);
      });
      if (disposed) return;
      const board = engine.board;
      refresh.current = sync.refresh;
      arrangeRef.current = (ids, at) => settleImported(board, ids, host, at);
      prepare.current = async () => {
        engine?.editor.close({ commit: true });
        await sync?.flush();
        sync?.assertSaved();
      };
      const commands = engine.commands;
      offPaste = listenPaste(commands, (files) => importRef.current(files));
      const selected = () => {
        const nodes = board.document.toJSON().nodes;
        useCanvasState.getState().selectNodes(
          board.selection.get().map((id) => {
            const node = nodes.find((item) => item.id === id);
            return { id, name: node?.name ?? id, type: node?.type ?? "" };
          }),
        );
      };
      off = board.on("selection:change", selected);
      board.selection.set(
        useCanvasState
          .getState()
          .nodes.map((node) => node.id)
          .filter((id) => board.nodes.get(id)),
      );
      selected();
      host.dataset.phase = "ready";
      onReady({
        ...engine,
        save: prepare.current,
        refresh: sync.refresh,
        importFiles: (files, at) => importRef.current(files, at),
        arrange: (ids, at) => settleImported(board, ids, host, at),
      });
    })().catch(async (cause) => {
      if (!disposed) {
        host.dataset.phase = "failed";
        setError(String(cause));
      }
      if (!disposed) {
        await engine?.destroy();
        engine = undefined;
      }
    });
    return () => {
      disposed = true;
      onReady(undefined);
      refresh.current = undefined;
      arrangeRef.current = () => {};
      prepare.current = undefined;
      off();
      offPaste();
      void (async () => {
        await initialized;
        engine?.editor.close({ commit: true });
        await sync?.dispose();
        if (engine) await engine.destroy();
      })();
    };
  }, [canvasId, onReady]);
  const importRef = useRef<ImportFiles>(async () => []);
  const [dropHint, setDropHint] = useState(false);
  const importFiles: ImportFiles = async (files, at) => {
    const ready = prepare.current;
    const pull = refresh.current;
    if (!files.length || importingRef.current || !ready || !pull) return [];
    importingRef.current = true;
    try {
      return await lockedImport(files, at, {
        upload: upload.mutateAsync,
        prepare: ready,
        refresh: pull,
        arrange: (ids) => arrangeRef.current(ids, at),
        fail: setError,
      });
    } finally {
      importingRef.current = false;
    }
  };
  importRef.current = importFiles;
  return (
    <div
      className="sky:absolute sky:inset-0 sky:overflow-hidden"
      role="application"
      aria-label={t("board.label")}
      inert={!!operation}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDropHint(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropHint(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDropHint(false);
        void importFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <div
        ref={surface}
        data-sky-board
        data-canvas-id={canvasId}
        className="sky:absolute sky:inset-0 sky:touch-none sky:outline-none"
      />
      <div
        ref={overlay}
        data-sky-board-overlay
        className="sky:absolute sky:inset-0 sky:pointer-events-none sky:z-4"
      />
      <div ref={text} className="sky:absolute sky:inset-0 sky:pointer-events-none sky:z-7" />
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void importFiles(files);
        }}
      />
      {dropHint && <DropHint />}
      {(error || upload.error) && (
        <div
          role="alert"
          className="sky:absolute sky:top-14 sky:left-3 sky:z-10 sky:text-xs sky:text-foreground sky:bg-surface sky:p-3 sky:rounded-md"
        >
          {error || String(upload.error)}
        </div>
      )}
    </div>
  );
}
