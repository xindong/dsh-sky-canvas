import { translate } from "../../i18n/index.ts";
import type { ImportInput } from "../previews/import.ts";
import { beginOperation, notify, updateOperation } from "./feedback.ts";

interface Deps {
  /** Upload and place the files on the server; reports before each file. */
  upload: (input: ImportInput) => Promise<string[]>;
  /** Close the editor and save, so the server writes on top of what the page has. */
  prepare: () => Promise<void>;
  /** Pull the server's document and apply it (the new nodes animate in); `true` while locked. */
  refresh: (force?: boolean) => Promise<void>;
  /** Lay out, select and reveal the new nodes (same algorithm as Tidy). */
  arrange: (ids: string[]) => void;
  fail: (message: string) => void;
}

/**
 * User import is a background job behind a global loading card, like Cindy's import lock: the
 * canvas is locked and takes no pushed changes while files upload, then it unlocks and pulls
 * everything once, so the whole batch lands (and animates) together.
 */
export async function lockedImport(
  files: File[],
  at: { x: number; y: number } | undefined,
  { upload, prepare, refresh, arrange, fail }: Deps,
): Promise<string[]> {
  const total = files.length;
  let release: () => void;
  try {
    release = beginOperation(
      translate(total > 1 ? "import.titleMulti" : "import.titleSingle", { total }),
      translate("import.syncing"),
    );
  } catch (cause) {
    notify(String(cause instanceof Error ? cause.message : cause), true);
    return [];
  }
  let created: string[] = [];
  try {
    await prepare();
    created = await upload({
      files,
      at,
      onProgress: (done, count, name) =>
        updateOperation(
          translate("import.preparing", { index: done + 1, total: count, name }),
          done / count,
        ),
    });
    // Still locked: the batch lands, is laid out and revealed as one step, then the card goes.
    await refresh(true);
    arrange(created);
  } catch (cause) {
    fail(String(cause));
    await refresh(true).catch(() => {});
  } finally {
    release();
  }
  if (created.length) notify(translate("import.done", { count: created.length }));
  return created;
}
