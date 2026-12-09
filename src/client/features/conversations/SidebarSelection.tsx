import type { PanelInfo } from "@deepseek-ai/dsh-client-ui-layout/client";
import type { PropsRuntime } from "@deepseek-ai/dsh-client-ui-slots/client";
import { WORKBENCH_PANEL } from "../workbench/navigation.ts";
import { currentSidebarSession } from "./current-session.ts";

/** Restore native row paint without replacing the host's tree or its navigation. */
export function SidebarSelection({ useSessions, usePanelInfo }: PropsRuntime<"shell.overlay">) {
  const visible = usePanelInfo((info: PanelInfo) => info.activePanelId === WORKBENCH_PANEL);
  const current = useSessions(currentSidebarSession);
  if (!visible || !current) return null;
  return (
    <style>{`[data-row-key="${CSS.escape(`session:${current}`)}"] {
      background-color: var(--dsw-alias-interactive-bg-hover);
    }`}</style>
  );
}
