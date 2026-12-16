import type {
  SessionListState,
  SessionSnapshot,
} from "@deepseek-ai/dsh-api-session-controller/client";
import type {
  ConversationViewsProps,
  InputState,
} from "@deepseek-ai/dsh-client-ui-conversation/client";
import { useContext, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../i18n/index.ts";
import type { NativeConversationProps } from "../workbench/host.ts";
import { ChatOutlet } from "./outlet.ts";
import { insertPlaybookQuote, readPlaybookQuotes } from "./playbookQuote.ts";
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
  useSessions,
  useInput,
  inputActions,
  renderFactorySlot,
  host,
}: NativeConversationProps) {
  const t = useT();
  const anchor = useRef<HTMLSpanElement>(null);
  const phase = useSession((session: SessionSnapshot | undefined) =>
    !session ? "hero" : session.openState === "loading" ? "settling" : "active",
  );
  const title = useSessions((list: SessionListState) =>
    sessionId ? list.byId[sessionId]?.displayTitle : undefined,
  );
  useEffect(() => {
    useConversationTarget.setState({ title });
    return () => useConversationTarget.setState({ title: undefined });
  }, [title]);
  const canEdit = useInput((input: InputState) => input?.phase === "plain");
  useEffect(() => {
    const id = sessionId;
    useConversationTarget.setState({
      send: id ? (text: string) => host.send(id, text) : undefined,
      applyPlaybook:
        id && canEdit && inputActions
          ? (playbook) => {
              const conversation = anchor.current?.closest("[data-sky-conversation]");
              if (
                conversation &&
                readPlaybookQuotes(conversation).some(({ name }) => name === playbook.name)
              ) {
                return true;
              }
              return insertPlaybookQuote(
                inputActions,
                playbook,
                t("composer.playbookLine", playbook),
              );
            }
          : undefined,
    });
    return () => useConversationTarget.setState({ send: undefined, applyPlaybook: undefined });
  }, [sessionId, host, canEdit, inputActions, t]);
  return (
    <>
      <span ref={anchor} hidden />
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
