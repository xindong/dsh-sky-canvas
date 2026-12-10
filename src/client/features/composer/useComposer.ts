import { useRef, useState } from "react";
import { translate } from "../../i18n/index.ts";
import { useConversationTarget } from "../conversations/target.ts";

export type Attached = { id: string; name: string };

/** Draft text, attached playbooks and the send flow of the bottom composer. */
export function useComposer(flush: () => Promise<void>) {
  const send = useConversationTarget((state) => state.send);
  const [text, setText] = useState("");
  const [attached, setAttached] = useState<Attached[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const instruction = text.trim();
  const canSend = (instruction.length > 0 || attached.length > 0) && !busy;
  async function submit() {
    if (!canSend) return;
    if (!send) return setError(translate("composer.noSession"));
    setBusy(true);
    setError("");
    try {
      // The Agent reads the saved canvas, so push pending edits first.
      await flush().catch(() => {});
      const lines = attached.map((p) =>
        translate("composer.playbookLine", { name: p.name, id: p.id }),
      );
      await send([...lines, instruction].filter(Boolean).join("\n"));
      setText("");
      setAttached([]);
    } catch (cause) {
      setError(translate("composer.sendFailed", { message: String(cause) }));
    } finally {
      setBusy(false);
    }
  }
  const attach = (item: Attached) =>
    setAttached((list) => (list.some((p) => p.id === item.id) ? list : [...list, item]));
  const detach = (id: string) => setAttached((list) => list.filter((p) => p.id !== id));
  return { text, setText, attached, attach, detach, busy, error, input, canSend, submit };
}
