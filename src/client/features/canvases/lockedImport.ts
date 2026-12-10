import { translate } from "../../i18n/index.ts";
import type { ImportInput } from "../previews/import.ts";
import { beginOperation, notify, updateOperation } from "./feedback.ts";

const UPLOAD_SHARE = 0.75;
interface Deps {
  /** Upload and place the files on the server; reports before each file. */
  upload: (input: ImportInput) => Promise<{ created: string[]; failed: string[] }>;
  /** Close the editor and save, so the server writes on top of what the page has. */
  prepare: () => Promise<void>;
  /** Pull the server's document and apply it (the new nodes animate in); `true` while locked. */
  refresh: (force?: boolean) => Promise<void>;
  /**
   * Warm previews and correct shapes (reporting each node as it finishes), then lay out, select
   * and reveal the new nodes with the Tidy algorithm.
   */
  arrange: (ids: string[], onSettled: (done: number, total: number) => void) => Promise<void>;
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
  let failed: string[] = [];
  try {
    await prepare();
    // One bar for both steps, uploads weighted 3 to previews 1 like Cindy: uploading fills the
    // first three quarters, previews the rest.
    const result = await upload({
      files,
      at,
      onProgress: (done, count, name) =>
        updateOperation(
          translate("import.preparing", { index: done + 1, total: count, name }),
          (done / count) * UPLOAD_SHARE,
        ),
    });
    created = result.created;
    failed = result.failed;
    // Still locked: the batch lands, settles, is laid out and revealed as one step.
    await refresh(true);
    await arrange(created, (done, count) =>
      updateOperation(
        translate("import.previewing", { done, total: count }),
        UPLOAD_SHARE + (done / count) * (1 - UPLOAD_SHARE),
      ),
    );
  } catch (cause) {
    fail(String(cause));
    await refresh(true).catch(() => {});
  } finally {
    release();
  }
  // One notice: failures stay up until closed, a clean import fades by itself.
  if (failed.length)
    notify(
      translate("import.doneWithFailures", {
        count: created.length,
        failed: failed.length,
        detail: failed.join("；"),
      }),
      true,
    );
  else if (created.length) notify(translate("import.done", { count: created.length }));
  return created;
}
