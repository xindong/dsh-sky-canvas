import { useEffect } from "react";

/**
 * The native composer seat is positioned over the right-hand chat; publish its height on the chat
 * outlet so the transcript can keep clear of it. The seat mounts later than the outlet, so watch for it.
 */
export function useSeatHeight(outlet: HTMLElement | null) {
  useEffect(() => {
    const section = outlet?.closest("[data-sky-workbench]");
    if (!outlet || !section) return;
    let seat: Element | null = null;
    const resize = new ResizeObserver(([entry]) => {
      const height = entry ? (entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height) : 0;
      outlet.style.setProperty("--sky-seat-height", `${Math.ceil(height)}px`);
    });
    const find = () => {
      const next = section.querySelector("[data-composer-seat]");
      if (next === seat) return;
      if (seat) resize.unobserve(seat);
      seat = next;
      if (seat) resize.observe(seat);
      else outlet.style.removeProperty("--sky-seat-height");
    };
    const mutations = new MutationObserver(find);
    mutations.observe(section, { childList: true, subtree: true });
    find();
    return () => {
      mutations.disconnect();
      resize.disconnect();
      outlet.style.removeProperty("--sky-seat-height");
    };
  }, [outlet]);
}
