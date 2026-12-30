import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument } from "pixiboardjs/core";
import { translate } from "../../../i18n/index.ts";
import { events as defaultEvents, type EventsClient } from "../../../lib/events.ts";
import { useFeedback } from "../feedback.ts";
import { rebase, retainUnsavedBoard } from "./rebase.ts";
import { applyRemoteDocument } from "./remote.ts";
import { coalesced, remoteDocument, serializePull } from "./remoteRead.ts";
import type { PrepareRemote } from "./remoteSettle.ts";
import { motion } from "./tidyMotion.ts";
import { restoreViewport } from "./viewport.ts";

/** Serialize local edits. A conflicting writer never silently overwrites the local board. */
export async function syncBoard(
  board: PixiBoard,
  canvasId: string,
  onError: (text: string) => void,
  events: Pick<EventsClient, "subscribe" | "status"> = defaultEvents,
  prepareRemote?: PrepareRemote,
  fitOnOpen?: () => Promise<unknown> | undefined,
) {
  const controller = new AbortController();
  const remoteDoc = remoteDocument(canvasId, controller.signal);
  let base = await remoteDoc.document();
  await board.document.load(base);
  if (fitOnOpen && base.nodes.length) await fitOnOpen();
  else restoreViewport(board, base);
  const snapshot = () => ({ ...board.document.toJSON(), viewport: board.viewport.get() });
  let savedSnapshot = JSON.stringify(snapshot());
  let dirty = false;
  let conflicted = false;
  let failed = false;
  let applying = false;
  let rebases = 0;
  let disposed = false;
  let pending: Promise<void> | undefined;
  const hasLocalChanges = () => dirty || JSON.stringify(snapshot()) !== savedSnapshot;
  const recovery = retainUnsavedBoard(board, canvasId, () => !!pending || hasLocalChanges());
  let rebased = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  };
  const canSave = () => !conflicted && !failed && !motion.nodes && !controller.signal.aborted;
  async function flush() {
    if (pending) {
      await pending;
      if (conflicted || failed) return;
    }
    pending ??= save().finally(() => {
      pending = undefined;
    });
    return pending;
  }
  async function save() {
    failed = false;
    do {
      rebased = false;
      await perform();
    } while (rebased || (dirty && canSave()));
  }
  const perform = async () => {
    if (hasLocalChanges()) dirty = true;
    if (!dirty || !canSave()) return;
    dirty = false;
    const document = snapshot();
    const serialized = JSON.stringify(document);
    try {
      const response = await remoteDoc.save(document, base.revision);
      if (response.status === 409) {
        applying = true;
        const merged =
          rebases++ < 5
            ? await rebase(board, base, response).finally(() => {
                applying = false;
              })
            : undefined;
        applying = false;
        if (merged) {
          base = merged;
          savedSnapshot = "";
          dirty = true;
          rebased = true;
          return;
        }
        conflicted = true;
        recovery.recover();
        throw new Error(translate("sync.conflict"));
      }
      if (!response.ok) throw new Error(translate("sync.saveFailed"));
      base = (await response.json()).document;
      savedSnapshot = serialized;
      dirty = JSON.stringify(snapshot()) !== savedSnapshot;
      rebases = 0;
      failed = false;
      onError("");
    } catch (cause) {
      failed = true;
      dirty = true;
      if (!controller.signal.aborted) onError(String(cause));
    } finally {
      if (dirty && !rebased && !conflicted && !disposed && !controller.signal.aborted)
        schedule(1000);
    }
  };
  const off = board.on("change", (event) => {
    if (applying || event.changeSet.origin === "remote") return;
    dirty = true;
    if (conflicted) recovery.recover();
    schedule(120);
  });
  let stale = false;
  const pullBlocked = () => dirty || !!pending || conflicted || controller.signal.aborted;
  const pull = async (
    force = false,
    stage?: (document: BoardDocument) => Promise<BoardDocument>,
  ) => {
    if (pullBlocked() || applying || motion.nodes || (useFeedback.getState().operation && !force)) {
      if (stage) throw new Error(translate("sync.unsaved"));
      stale = true;
      return;
    }
    stale = false;
    let prepared: ReturnType<PrepareRemote>;
    try {
      if ((await remoteDoc.revision()) === base.revision) return;
      const remote = await remoteDoc.document();
      if (remote.revision === base.revision) return;
      if (!force && !useFeedback.getState().operation) prepared = prepareRemote?.(remote);
      const ready = stage ? await stage(remote) : prepared ? await prepared.ready : remote;
      if (pullBlocked() || (!force && !prepared && useFeedback.getState().operation)) {
        if (stage) throw new Error(translate("sync.unsaved"));
        stale = true;
        return;
      }
      applying = true;
      await applyRemoteDocument(board, ready);
      base = remote;
      const remoteView = JSON.stringify(snapshot());
      prepared?.reveal();
      if (ready === remote && JSON.stringify(snapshot()) === remoteView) savedSnapshot = remoteView;
      else {
        // Preserve the server revision as the merge base until the staged geometry is saved.
        dirty = true;
        schedule(120);
      }
    } catch (cause) {
      if (stage) throw cause;
      if (!controller.signal.aborted) onError(String(cause));
    } finally {
      applying = false;
      prepared?.release();
    }
  };
  const refresh = serializePull(pull, () => {
    stale = true;
  });
  const kick = coalesced(refresh);
  const offPush = events.subscribe((event) => {
    if (event.type === "ready" || (event.type === "changed" && event.topics.includes("document")))
      kick();
  });
  let ticks = 0;
  const poll = setInterval(async () => {
    await flush();
    if (events.status !== "live" || stale || ++ticks % 8 === 0) kick();
  }, 2000);
  const viewportOff = board.on("viewport:change", () => {
    if (!applying) {
      dirty = true;
      schedule(500);
    }
  });
  return {
    refresh,
    flush,
    assertSaved: () => {
      if (conflicted || hasLocalChanges()) throw new Error(translate("sync.unsaved"));
    },
    dispose: async () => {
      disposed = true;
      off();
      offPush();
      viewportOff();
      clearTimeout(timer);
      clearInterval(poll);
      recovery.dispose();
      await flush();
      if (dirty) recovery.recover();
      controller.abort();
    },
  };
}
