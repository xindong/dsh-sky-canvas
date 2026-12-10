import { useContext } from "react";
import { createPortal } from "react-dom";
import { ChatOutlet } from "../features/conversations/outlet.ts";
import { SelectionContext } from "../features/conversations/SelectionContext.tsx";
import type { WorkbenchProps } from "../features/workbench/host.ts";
import { Workbench } from "../features/workbench/Workbench.tsx";
import { translate } from "../i18n/index.ts";
import { AgentPanel } from "./AgentPanel.tsx";

const SESSION_ID = "dev-session";

/** Replaces the host's native conversation: the same portal into the chat outlet, plus selection. */
function DevConversation() {
  const outlet = useContext(ChatOutlet);
  return (
    <>
      {outlet && createPortal(<AgentPanel sessionId={SESSION_ID} />, outlet)}
      <SelectionContext sessionId={SESSION_ID as never} />
    </>
  );
}

const props = {
  renderSlot: () => <DevConversation />,
  t: translate,
} as unknown as WorkbenchProps;

export function DevHost() {
  return <Workbench {...props} />;
}
