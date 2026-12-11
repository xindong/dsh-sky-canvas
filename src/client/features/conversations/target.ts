import { create } from "zustand";

/** Where the bottom composer delivers a message: the Session the host currently shows, if any. */
export const useConversationTarget = create<{
  title?: string;
  send?: (text: string) => Promise<void>;
  applyPlaybook?: (playbook: { id: string; name: string; description: string }) => boolean;
}>(() => ({}));
