import { type RefObject, useRef } from "react";
import { useImportFiles } from "../previews/import.ts";
import { lockedImport } from "./lockedImport.ts";

export type ImportFiles = (files: File[], at?: { x: number; y: number }) => Promise<string[]>;
export interface BoardHandles {
  prepare: RefObject<(() => Promise<void>) | undefined>;
  refresh: RefObject<((force?: boolean) => Promise<void>) | undefined>;
  arrange: RefObject<
    (
      ids: string[],
      options?: {
        at?: { x: number; y: number };
        onSettled?: (done: number, total: number) => void;
      },
    ) => Promise<void>
  >;
}

/** The board's one import entry (toolbar, drop, paste, link-drop): a locked background job. */
export function useBoardImport(
  canvasId: string | undefined,
  handles: BoardHandles,
  fail: (message: string) => void,
) {
  const upload = useImportFiles(canvasId);
  const running = useRef(false);
  const importFiles: ImportFiles = async (files, at) => {
    const prepare = handles.prepare.current;
    const refresh = handles.refresh.current;
    if (!files.length || running.current || !prepare || !refresh) return [];
    running.current = true;
    try {
      return await lockedImport(files, at, {
        upload: upload.mutateAsync,
        prepare,
        refresh,
        arrange: (ids, onSettled) =>
          handles.arrange.current?.(ids, { at, onSettled }) ?? Promise.resolve(),
        fail,
      });
    } finally {
      running.current = false;
    }
  };
  return { importFiles, uploadError: upload.error };
}
