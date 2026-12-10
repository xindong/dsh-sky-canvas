import { type RefObject, useEffect, useRef, useState } from "react";
import { useImportFiles } from "../previews/import.ts";
import { type BoardEngine, createEngine } from "./board/engine.ts";
import { syncBoard } from "./board/sync.ts";
import { useFeedback } from "./feedback.ts";
import { useCanvasState } from "./state.ts";

export type ReadyBoard = BoardEngine & {
  save: () => Promise<void>;
  refresh: () => Promise<void>;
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
  const surface = useRef<HTMLDivElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const upload = useImportFiles(canvasId);
  const operation = useFeedback((state) => state.operation);
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const prepare = useRef<(() => Promise<void>) | undefined>(undefined);
  const refresh = useRef<(() => Promise<void>) | undefined>(undefined);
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
      refresh.current = sync.refresh;
      prepare.current = async () => {
        engine?.editor.close({ commit: true });
        await sync?.flush();
        sync?.assertSaved();
      };
      const commands = engine.commands;
      const onPaste = (event: ClipboardEvent) => {
        const target = event.target;
        if (
          target instanceof HTMLElement &&
          (target.closest("input,textarea") || target.isContentEditable)
        )
          return;
        const files = Array.from(event.clipboardData?.files ?? []);
        const text = event.clipboardData?.getData("text/plain")?.trim();
        if (files.length) void importRef.current(files);
        else if (commands.canPaste()) void commands.paste();
        else if (text)
          void importRef.current([new File([text], "pasted.md", { type: "text/markdown" })]);
        else return;
        event.preventDefault();
      };
      window.addEventListener("paste", onPaste);
      offPaste = () => window.removeEventListener("paste", onPaste);
      const board = engine.board;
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
      onReady({ ...engine, save: prepare.current, refresh: sync.refresh });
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
  const importRef = useRef<(files: File[]) => Promise<void>>(async () => {});
  const [dropHint, setDropHint] = useState(false);
  const importFiles = async (files: File[]) => {
    if (!files.length || importingRef.current || !prepare.current) return;
    importingRef.current = true;
    setImporting(true);
    try {
      await prepare.current();
      await upload.mutateAsync(files);
    } catch (cause) {
      setError(String(cause));
    } finally {
      await refresh.current?.();
      importingRef.current = false;
      setImporting(false);
    }
  };
  importRef.current = importFiles;
  return (
    <div
      className="sky:absolute sky:inset-0 sky:overflow-hidden"
      role="application"
      aria-label="无限画布"
      inert={importing || !!operation}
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
      {dropHint && (
        <div className="sky:pointer-events-none sky:absolute sky:inset-3 sky:z-10 sky:grid sky:place-items-center sky:rounded-lg sky:border-2 sky:border-dashed sky:border-primary sky:bg-primary/5 sky:text-sm sky:text-primary">
          松开鼠标，导入到画布
        </div>
      )}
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
