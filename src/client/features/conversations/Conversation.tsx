import type { SessionSnapshot } from "@deepseek-ai/dsh-api-session-controller/client";
import type { ConversationViewsProps } from "@deepseek-ai/dsh-client-ui-conversation/client";
import { useContext, useEffect } from "react";
import { createPortal } from "react-dom";
import type { NativeConversationProps } from "../workbench/host.ts";
import { ChatOutlet } from "./outlet.ts";
import { SelectionContext } from "./SelectionContext.tsx";
import { useConversationTarget } from "./target.ts";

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
  useEffect(() => {
    const id = sessionId;
    useConversationTarget.setState({
      send: id ? (text: string) => host.send(id, text) : undefined,
    });
    return () => useConversationTarget.setState({ send: undefined });
  }, [sessionId, host]);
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
      <SelectionContext key={sessionId ?? "empty"} sessionId={sessionId} />
    </>
  );
}
