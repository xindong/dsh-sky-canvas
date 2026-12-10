import { create } from "zustand";
import { translate } from "../../i18n/index.ts";

export const useFeedback = create<{
  operation?: { id: string; title: string; subtitle: string; progress?: number };
  notice?: { id: string; title: string; error: boolean };
}>(() => ({}));
export function beginOperation(title: string, subtitle: string) {
  if (useFeedback.getState().operation) throw new Error(translate("busy.wait"));
  const id = crypto.randomUUID();
  useFeedback.setState({ operation: { id, title, subtitle } });
  return () => {
    if (useFeedback.getState().operation?.id === id) useFeedback.setState({ operation: undefined });
  };
}
/** Move the visible card forward: what is happening now and how far along (0..1). */
export function updateOperation(subtitle: string, progress?: number) {
  const current = useFeedback.getState().operation;
  if (current) useFeedback.setState({ operation: { ...current, subtitle, progress } });
}
/** Lock held on behalf of the backend (not a user action): never throws, yields to a user operation. */
export function holdOperation(id: string, title: string, subtitle: string) {
  const current = useFeedback.getState().operation;
  if (current && current.id !== id) return () => {};
  useFeedback.setState({ operation: { id, title, subtitle } });
  return () => {
    if (useFeedback.getState().operation?.id === id) useFeedback.setState({ operation: undefined });
  };
}
export function notify(title: string, error = false) {
  useFeedback.setState({ notice: { id: crypto.randomUUID(), title, error } });
}
