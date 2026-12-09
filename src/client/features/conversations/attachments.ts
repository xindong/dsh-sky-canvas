import type { Context } from "@deepseek-ai/cordis";
import type { SessionReference } from "@deepseek-ai/dsh-api-session-controller/client";
import type {
  ComposerAttachment,
  DraftAttachmentId,
} from "@deepseek-ai/dsh-client-ui-conversation/client";

/** Controller attachment methods are version-bound, not part of public IConversation. */
export const ATTACHMENT_HOST_VERSION = "0.2.3-alpha.4";

interface DraftController {
  createDrafts(
    sessionId: SessionReference["sessionId"],
    files: readonly File[],
    uploadImages: boolean,
  ): readonly ComposerAttachment[];
  releaseDraftAttachment(id: DraftAttachmentId): void;
}

export interface SelectionImage {
  readonly id: string;
  readonly url: string;
  readonly name: string;
  readonly mime: string;
}

function draftController(candidate: unknown): DraftController {
  if (
    typeof candidate !== "object" ||
    candidate === null ||
    !("createDrafts" in candidate) ||
    typeof candidate.createDrafts !== "function" ||
    !("releaseDraftAttachment" in candidate) ||
    typeof candidate.releaseDraftAttachment !== "function"
  ) {
    throw new Error(`DSH 附件适配需要 ${ATTACHMENT_HOST_VERSION} 的 ConversationController`);
  }
  return candidate as DraftController;
}

/**
 * Own only this canvas selection's native drafts; never replace manual attachments.
 * onRemove is reserved: batched InputState cannot distinguish user removal from
 * successful submission, so this adapter deliberately never infers deselection.
 */
export function createSelectionBridge(
  ctx: Context,
  reference: SessionReference,
  _onRemove?: (imageId: string) => void,
) {
  const controller = draftController(ctx.conversation);
  const input = ctx.conversation.input.for(reference.binding.ctx);
  const owned = new Map<string, { draftId: DraftAttachmentId; url: string }>();
  let pending: AbortController | undefined;
  let disposed = false;
  const busy = () => {
    const phase = input.state.getSnapshot().phase;
    return phase === "adjudicating" || phase === "submitting" || phase === "sending";
  };
  const remove = (imageId: string) => {
    const entry = owned.get(imageId);
    if (entry === undefined) return;
    input.removeAttachment(entry.draftId);
    controller.releaseDraftAttachment(entry.draftId);
    owned.delete(imageId);
  };

  return {
    async replace(images: readonly SelectionImage[]): Promise<void> {
      pending?.abort();
      if (disposed) return;
      const operation = new AbortController();
      pending = operation;
      const selected = new Map(images.map((image) => [image.id, image]));
      const currentIds = new Set(input.state.getSnapshot().attachmentIds);
      const missing = [...selected.values()].filter((image) => {
        const entry = owned.get(image.id);
        return entry === undefined || entry.url !== image.url || !currentIds.has(entry.draftId);
      });
      try {
        const files = await Promise.all(
          missing.map(async (image) => {
            const response = await fetch(image.url, { signal: operation.signal });
            if (!response.ok) throw new Error(`读取图片失败：${image.name}`);
            const blob = await response.blob();
            const type = blob.type || image.mime;
            if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(type)) {
              throw new Error(`DSH 暂不支持此图片格式：${image.name}`);
            }
            return new File([blob], image.name, { type });
          }),
        );
        if (disposed || operation.signal.aborted) return;
        if (busy()) throw new Error("输入框正在发送，请稍后重新选择图片");
        for (const [imageId, entry] of owned) {
          const image = selected.get(imageId);
          if (image === undefined || image.url !== entry.url || !currentIds.has(entry.draftId)) {
            remove(imageId);
          }
        }
        const created: DraftAttachmentId[] = [];
        try {
          for (let index = 0; index < missing.length; index += 1) {
            const image = missing[index];
            const file = files[index];
            if (image === undefined || file === undefined) continue;
            const drafts = controller.createDrafts(
              reference.sessionId,
              [file],
              reference.binding.session.getSnapshot().subagent === null,
            );
            for (const draft of drafts) created.push(draft.id);
            const draft = drafts[0];
            if (draft !== undefined) owned.set(image.id, { draftId: draft.id, url: image.url });
          }
          if (created.length > 0 && !input.addAttachments(created)) {
            throw new Error("输入框暂时无法接收画布图片");
          }
        } catch (error) {
          const failed = new Set(created);
          for (const [imageId, entry] of owned) {
            if (failed.has(entry.draftId)) remove(imageId);
          }
          throw error;
        }
      } catch (error) {
        const cancelled = operation.signal.aborted;
        operation.abort();
        if (!cancelled) throw error;
      } finally {
        if (pending === operation) pending = undefined;
      }
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      pending?.abort();
      // Admission already owns in-flight attachments; releasing them can break sending.
      if (!busy()) for (const imageId of owned.keys()) remove(imageId);
      owned.clear();
    },
  };
}
