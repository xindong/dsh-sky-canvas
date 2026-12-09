import type { SessionSnapshot } from "@deepseek-ai/dsh-api-session-controller/client";
import type { ConversationViewsProps } from "@deepseek-ai/dsh-client-ui-conversation/client";
import { useContext } from "react";
import { createPortal } from "react-dom";
import type { NativeConversationProps } from "../workbench/host.ts";
import { ChatOutlet } from "./outlet.ts";
import { SelectionAttachments } from "./SelectionAttachments.tsx";

function ChatView({ renderSlot }: ConversationViewsProps) {
  const outlet = useContext(ChatOutlet);
  return outlet ? createPortal(renderSlot("conversation.session", { view: "chat" }), outlet) : null;
}

/** The framework binds this child to the same current Session as the native sidebar. */
export function WorkbenchConversation({
  sessionId,
  useSession,
  renderFactorySlot,
  host,
}: NativeConversationProps) {
  const phase = useSession((session: SessionSnapshot | undefined) =>
    !session ? "hero" : session.openState === "loading" ? "settling" : "active",
  );
  return (
    <>
      {renderFactorySlot(
        "conversation.content",
        {
          variant: "embedded",
          phase,
          hero: !sessionId,
          onWorkspaceSelected: host.openWorkspace,
        },
        { slots: { views: ChatView } },
      )}
      <SelectionAttachments key={sessionId ?? "empty"} host={host} sessionId={sessionId} />
    </>
  );
}
