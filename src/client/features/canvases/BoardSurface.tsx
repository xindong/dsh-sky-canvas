import { type RefObject, useEffect, useRef, useState } from "react";
import { useT } from "../../i18n/index.ts";
import { type BoardEngine, createEngine } from "./board/engine.ts";
import { listenPaste } from "./board/paste.ts";
import { revealNodes, stageImported } from "./board/reflow.ts";
import { prepareRemoteMedia } from "./board/remoteSettle.ts";
import { repairLegacyNodes } from "./board/settle.ts";
import { syncBoard } from "./board/sync.ts";
import { fitUncovered } from "./board/viewport.ts";
import { attachViewRequests } from "./board/viewRequest.ts";
import { DropHint } from "./DropHint.tsx";
import { EmptyHint } from "./EmptyHint.tsx";
import { useFeedback } from "./feedback.ts";
import { bindBoardSelection } from "./state.ts";
import { useAgentImportLock } from "./useAgentImportLock.ts";
import { type ImportFiles, useBoardImport } from "./useBoardImport.ts";

export type { ImportFiles };
export type ReadyBoard = BoardEngine & {
  save: () => Promise<void>;
  refresh: (force?: boolean) => Promise<void>;
  importFiles: ImportFiles;
  /** Lay out, select and reveal the nodes an import or asset placement just added. */
  arrange: (
    ids: string[],
    options?: { at?: { x: number; y: number }; onSettled?: (done: number, total: number) => void },
  ) => Promise<void>;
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
  const [boardForHint, setBoardForHint] = useState<BoardEngine["board"]>();
  const [error, setError] = useState("");
  const operation = useFeedback((state) => state.operation);
  const prepare = useRef<(() => Promise<void>) | undefined>(undefined);
  const refresh = useRef<((force?: boolean) => Promise<void>) | undefined>(undefined);
  const arrangeRef = useRef<ReadyBoard["arrange"]>(async () => {});
  useAgentImportLock(canvasId, () => void refresh.current?.());
  useEffect(() => {
    if (!canvasId || !surface.current || !overlay.current || !text.current) return;
    const host = surface.current;
    host.dataset.phase = "starting";
    const overlayHost = overlay.current;
    const textHost = text.current;
    const opening = new AbortController();
    let disposed = false;
    let engine: BoardEngine | undefined;
    let sync: Awaited<ReturnType<typeof syncBoard>> | undefined;
    let off = () => {};
    let offPaste = () => {};
    setError("");
    const initialized = (async () => {
      engine = await createEngine(host, overlayHost, textHost);
      if (disposed) return;
      const { board, service, materialize } = engine;
      sync = await syncBoard(
        board,
        canvasId,
        (text) => {
          if (!disposed) setError(text);
        },
        undefined,
        prepareRemoteMedia(board, service, host, (ids) => {
          if (disposed) return;
          requestAnimationFrame(() => {
            if (!disposed) materialize(ids);
          });
        }),
        () =>
          fitUncovered(
            board,
            board.nodes.list().map((node) => node.id),
            host,
            { signal: opening.signal },
          ),
      );
      if (disposed) return;
      refresh.current = sync.refresh;
      const activeSync = sync;
      const arrange: ReadyBoard["arrange"] = async (ids, options) => {
        await activeSync.refresh(true, (document) =>
          stageImported(document, service, ids, host, options),
        );
        if (disposed) return;
        const present = ids.filter((id) => board.nodes.get(id));
        if (!present.length) return;
        board.selection.set(present);
        revealNodes(board, present, host);
        requestAnimationFrame(() => {
          if (disposed) return;
          engine?.materialize(present);
          board.focus();
        });
      };
      arrangeRef.current = arrange;
      prepare.current = async () => {
        engine?.editor.close({ commit: true });
        await sync?.flush();
        sync?.assertSaved();
      };
      const commands = engine.commands;
      offPaste = listenPaste(commands, (files) => importRef.current(files));
      const offSelection = bindBoardSelection(board);
      const offView = attachViewRequests(board, host);
      off = () => {
        offSelection();
        offView();
      };
      setBoardForHint(board);
      host.dataset.phase = "ready";
      repairLegacyNodes(board, service);
      onReady({
        ...engine,
        save: prepare.current,
        refresh: sync.refresh,
        importFiles: (files, at) => importRef.current(files, at),
        arrange,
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
      opening.abort();
      onReady(undefined);
      refresh.current = undefined;
      arrangeRef.current = async () => {};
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
  const { importFiles, uploadError } = useBoardImport(
    canvasId,
    { prepare, refresh, arrange: arrangeRef },
    setError,
  );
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
      {!dropHint && !operation && !error && boardForHint && <EmptyHint board={boardForHint} />}
      {(error || uploadError) && (
        <div
          role="alert"
          className="sky:absolute sky:top-14 sky:left-3 sky:z-10 sky:text-xs sky:text-foreground sky:bg-surface sky:p-3 sky:rounded-md"
        >
          {error || String(uploadError)}
        </div>
      )}
    </div>
  );
}
