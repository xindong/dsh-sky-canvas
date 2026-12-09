import { afterEach, describe, expect, mock, test } from "bun:test";
import type { Context } from "@deepseek-ai/cordis";
import type { SessionReference } from "@deepseek-ai/dsh-api-session-controller/client";
import type { DraftAttachmentId, InputState } from "@deepseek-ai/dsh-client-ui-conversation/client";
import { createSelectionBridge, type SelectionImage } from "./attachments.ts";

const draftId = (id: string) => id as DraftAttachmentId;
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const image = (id: string): SelectionImage => ({
  id,
  url: `https://canvas.test/${id}.png`,
  name: `${id}.png`,
  mime: "image/png",
});
const response = () => new Response(new Blob(["image bytes"], { type: "image/png" }));

function fixture() {
  let phase: InputState["phase"] = "plain";
  let ids: DraftAttachmentId[] = [];
  let serial = 0;
  const drafts = new Map<DraftAttachmentId, File>();
  const removeAttachment = mock((id: DraftAttachmentId) => {
    ids = ids.filter((candidate) => candidate !== id);
    return true;
  });
  const releaseDraftAttachment = mock((id: DraftAttachmentId) => drafts.delete(id));
  const createDrafts = mock((_session: string, files: readonly File[], _upload: boolean) =>
    files.map((file) => {
      const id = `draft-${++serial}` as DraftAttachmentId;
      drafts.set(id, file);
      return { id, file };
    }),
  );
  const addAttachments = mock((next: readonly DraftAttachmentId[]) => {
    ids.push(...next);
    return true;
  });
  const input = {
    state: { getSnapshot: () => ({ phase, attachmentIds: ids }) },
    removeAttachment,
    addAttachments,
  };
  const ctx = {
    conversation: {
      createDrafts,
      releaseDraftAttachment,
      input: { for: () => input },
    },
  } as unknown as Context;
  const reference = {
    sessionId: "session-1",
    binding: { ctx: {}, session: { getSnapshot: () => ({ subagent: null }) } },
  } as unknown as SessionReference;
  const bridge = createSelectionBridge(ctx, reference);
  return {
    bridge,
    drafts,
    createDrafts,
    removeAttachment,
    releaseDraftAttachment,
    ids: () => ids,
    setPhase: (next: InputState["phase"]) => {
      phase = next;
    },
    addManual: () => {
      ids.push(draftId("manual") as DraftAttachmentId);
    },
    consume: () => {
      ids = ids.filter((id) => !drafts.has(id));
      drafts.clear();
    },
  };
}

describe("canvas selection → native attachment bridge", () => {
  test("registers browser files and adds native draft ids", async () => {
    globalThis.fetch = mock(async () => response()) as unknown as typeof fetch;
    const f = fixture();
    await f.bridge.replace([image("a")]);
    expect(f.ids()).toEqual([draftId("draft-1")]);
    const file = f.drafts.get(f.ids()[0] as DraftAttachmentId);
    expect(file?.name).toBe("a.png");
    expect(file?.type).toBe("image/png");
    expect(f.createDrafts.mock.calls[0]?.[2]).toBe(true);
  });

  test("replacement and disposal leave manual attachments intact", async () => {
    globalThis.fetch = mock(async () => response()) as unknown as typeof fetch;
    const f = fixture();
    f.addManual();
    await f.bridge.replace([image("a"), image("b")]);
    await f.bridge.replace([image("b")]);
    expect(f.ids()).toEqual([draftId("manual"), draftId("draft-2")]);
    expect(f.releaseDraftAttachment.mock.calls).toEqual([[draftId("draft-1")]]);
    f.bridge.dispose();
    expect(f.ids()).toEqual([draftId("manual")]);
    expect(f.releaseDraftAttachment.mock.calls).toEqual([
      [draftId("draft-1")],
      [draftId("draft-2")],
    ]);
  });

  test("quick replacement aborts old fetch and ignores its late response", async () => {
    const pending = Promise.withResolvers<Response>();
    let oldSignal: AbortSignal | null | undefined;
    globalThis.fetch = mock(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).includes("/a.png")) {
        oldSignal = init?.signal;
        return pending.promise;
      }
      return response();
    }) as unknown as typeof fetch;
    const f = fixture();
    const old = f.bridge.replace([image("a")]);
    await f.bridge.replace([image("b")]);
    expect(oldSignal?.aborted).toBe(true);
    pending.resolve(response());
    await old;
    expect([...f.drafts.values()].map((file) => file.name)).toEqual(["b.png"]);
  });

  test("dispose cancels pending work even if fetch ignores its signal", async () => {
    const pending = Promise.withResolvers<Response>();
    globalThis.fetch = mock(() => pending.promise) as unknown as typeof fetch;
    const f = fixture();
    const replacing = f.bridge.replace([image("a")]);
    f.bridge.dispose();
    pending.resolve(response());
    await replacing;
    await f.bridge.replace([image("b")]);
    expect(f.createDrafts).not.toHaveBeenCalled();
    expect(f.ids()).toEqual([]);
  });

  test("sending blocks replacement and does not release in-flight attachments", async () => {
    globalThis.fetch = mock(async () => response()) as unknown as typeof fetch;
    const f = fixture();
    await f.bridge.replace([image("a")]);
    f.setPhase("sending");
    await expect(f.bridge.replace([])).rejects.toThrow("正在发送");
    f.bridge.dispose();
    expect(f.ids()).toEqual([draftId("draft-1")]);
    expect(f.removeAttachment).not.toHaveBeenCalled();
    expect(f.releaseDraftAttachment).not.toHaveBeenCalled();
  });

  test("cleanup after host consumption is idempotent and protects manual ids", async () => {
    globalThis.fetch = mock(async () => response()) as unknown as typeof fetch;
    const f = fixture();
    f.addManual();
    await f.bridge.replace([image("a")]);
    f.consume();
    await f.bridge.replace([]);
    f.bridge.dispose();
    expect(f.ids()).toEqual([draftId("manual")]);
    expect(f.drafts.size).toBe(0);
    expect(f.releaseDraftAttachment.mock.calls).toEqual([[draftId("draft-1")]]);
  });
});
