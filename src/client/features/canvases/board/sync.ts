import type { PixiBoard } from "pixiboardjs";
import type { BoardDocument } from "pixiboardjs/core";
import { translate } from "../../../i18n/index.ts";
import { events as defaultEvents, type EventsClient } from "../../../lib/events.ts";
import { useFeedback } from "../feedback.ts";
import { applyRemote } from "./remote.ts";
import { coalesced, remoteReader } from "./remoteRead.ts";
import { motion } from "./tidyMotion.ts";

/** Serialize local edits. A conflicting writer never silently overwrites the local board. */
export async function syncBoard(
  board: PixiBoard,
  canvasId: string,
  onError: (text: string) => void,
  events: Pick<EventsClient, "subscribe" | "status"> = defaultEvents,
) {
  const controller = new AbortController();
  const remoteDoc = remoteReader(canvasId, controller.signal);
  const url = remoteDoc.url;
  const read = remoteDoc.document;
  let base = await read();
  await board.document.load(base);
  // No saved view (first open, Agent-made canvas): show everything, like Cindy's fitNodes.
  if (base.viewport) board.viewport.set(base.viewport);
  else if (base.nodes.length) board.viewport.fitNodes(base.nodes.map((node) => node.id));
  const snapshot = () => ({ ...board.document.toJSON(), viewport: board.viewport.get() });
  let savedSnapshot = JSON.stringify(snapshot());
  let dirty = false;
  let saving = false;
  let conflicted = false;
  let failed = false;
  let applying = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: Promise<void> | undefined;
  const flush = (): Promise<void> => {
    if (pending)
      return pending.then(() =>
        !conflicted && !failed && (dirty || JSON.stringify(snapshot()) !== savedSnapshot)
          ? flush()
          : undefined,
      );
    pending = perform().finally(() => {
      pending = undefined;
    });
    return pending;
  };
  const perform = async () => {
    if (JSON.stringify(snapshot()) !== savedSnapshot) dirty = true;
    if (!dirty || saving || conflicted || motion.nodes || controller.signal.aborted) return;
    saving = true;
    dirty = false;
    const document = snapshot();
    const serialized = JSON.stringify(document);
    try {
      const response = await fetch(url, {
        method: "PUT",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ baseRevision: base.revision, document }),
      });
      if (response.status === 409) {
        conflicted = true;
        // Preserve the exact unsaved snapshot for recovery, including further local edits.
        sessionStorage.setItem(
          `sky-canvas:recovery:${canvasId}`,
          JSON.stringify(board.document.toJSON()),
        );
        throw new Error(translate("sync.conflict"));
      }
      if (!response.ok) throw new Error(translate("sync.saveFailed"));
      base = (await response.json()).document;
      savedSnapshot = serialized;
      failed = false;
      onError("");
    } catch (cause) {
      failed = true;
      dirty = true;
      if (!controller.signal.aborted) onError(String(cause));
    } finally {
      saving = false;
      if (dirty && !conflicted && !controller.signal.aborted)
        timer = setTimeout(() => void flush(), 1000);
    }
  };
  const off = board.on("change", (event) => {
    if (applying || event.changeSet.origin === "remote") return;
    dirty = true;
    if (conflicted)
      sessionStorage.setItem(
        `sky-canvas:recovery:${canvasId}`,
        JSON.stringify(board.document.toJSON()),
      );
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), 120);
  });
  // Set when a refresh was due but the board was busy (editing, saving, locked, animating):
  // the next tick picks it up, so a push that arrives mid-save is never lost.
  let stale = false;
  const refresh = async () => {
    // A locked board (Agent import) takes no remote changes; unlocking reconciles once, so the
    // whole batch lands together and animates together.
    if (
      dirty ||
      saving ||
      applying ||
      conflicted ||
      motion.nodes ||
      useFeedback.getState().operation ||
      controller.signal.aborted
    ) {
      stale = true;
      return;
    }
    stale = false;
    try {
      if ((await remoteDoc.revision()) === base.revision) return;
      const remote = await read();
      if (dirty || saving || conflicted || controller.signal.aborted) {
        stale = true;
        return;
      }
      if (remote.revision === base.revision) return;
      applying = true;
      if (!applyRemote(board, remote)) {
        const viewport = board.viewport.get();
        const selection = board.selection.get();
        await board.document.load(remote);
        board.viewport.set(viewport);
        board.selection.set(selection.filter((id) => board.nodes.get(id)));
      }
      base = remote;
      savedSnapshot = JSON.stringify(snapshot());
    } catch (cause) {
      if (!controller.signal.aborted) onError(String(cause));
    } finally {
      applying = false;
    }
  };
  // Server push says "something changed, pull it"; polling is only the safety net. While the
  // stream is live the net is slow; the moment it is down we poll fast, as before push existed.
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
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 500);
    }
  });
  const beforeUnload = (event: BeforeUnloadEvent) => {
    if (!dirty && !saving && JSON.stringify(snapshot()) === savedSnapshot) return;
    sessionStorage.setItem(
      `sky-canvas:recovery:${canvasId}`,
      JSON.stringify(board.document.toJSON()),
    );
    event.preventDefault();
  };
  window.addEventListener("beforeunload", beforeUnload);
  return {
    refresh,
    flush,
    assertSaved: () => {
      if (dirty || conflicted || JSON.stringify(snapshot()) !== savedSnapshot)
        throw new Error(translate("sync.unsaved"));
    },
    dispose: async () => {
      off();
      offPush();
      viewportOff();
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("beforeunload", beforeUnload);
      await flush();
      if (dirty || saving)
        sessionStorage.setItem(
          `sky-canvas:recovery:${canvasId}`,
          JSON.stringify(board.document.toJSON()),
        );
      controller.abort();
    },
  };
}
