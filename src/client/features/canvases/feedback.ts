import { create } from "zustand";

export const useFeedback = create<{
  operation?: { id: string; title: string; subtitle: string };
  notice?: { id: string; title: string; error: boolean };
}>(() => ({}));
export function beginOperation(title: string, subtitle: string) {
  if (useFeedback.getState().operation) throw new Error("请等待当前操作完成");
  const id = crypto.randomUUID();
  useFeedback.setState({ operation: { id, title, subtitle } });
  return () => {
    if (useFeedback.getState().operation?.id === id) useFeedback.setState({ operation: undefined });
  };
}
export function notify(title: string, error = false) {
  useFeedback.setState({ notice: { id: crypto.randomUUID(), title, error } });
}
