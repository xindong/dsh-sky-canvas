/** Cindy card semantics mapped to the current DSH host; no independent theme. */
const tokens: Record<string, string> = {
  "--sky-text": "--dsw-alias-label-primary",
  "--sky-text-2": "--dsw-alias-label-secondary",
  "--sky-danger": "--dsw-alias-state-error-primary",
  "--sky-surface": "--dsw-alias-bg-layer-1",
  "--sky-select": "--dsw-alias-button-info-fill",
  "--sky-cta-fg": "--dsw-alias-label-on-color",
  "--sky-canvas": "--dsw-alias-bg-base",
};
export function createCardTheme(host: HTMLElement) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  const listeners = new Set<() => void>();
  let signature = "";
  const color = (name: string, fallback = 0x808080) => {
    const value = getComputedStyle(host)
      .getPropertyValue(tokens[name] ?? name)
      .trim();
    if (!value || !context) return fallback;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const pixel = context.getImageData(0, 0, 1, 1).data;
    return (pixel[0] << 16) | (pixel[1] << 8) | pixel[2];
  };
  const check = () => {
    const next = Object.keys(tokens)
      .map((key) => color(key))
      .join("|");
    if (next === signature) return;
    const previous = signature;
    signature = next;
    if (previous) for (const listener of listeners) listener();
  };
  check();
  const observer = new MutationObserver(check);
  observer.observe(document.documentElement, { attributes: true });
  observer.observe(document.body, { attributes: true });
  const timer = setInterval(check, 1000);
  return {
    color,
    parse: (value: string | number) => {
      if (typeof value === "number") return { color: value & 0xffffff, alpha: 1 };
      if (!context) return { color: 0, alpha: 0 };
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      const pixel = context.getImageData(0, 0, 1, 1).data;
      return { color: (pixel[0] << 16) | (pixel[1] << 8) | pixel[2], alpha: pixel[3] / 255 };
    },
    dark: () => {
      const c = color("--sky-canvas");
      return 0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255) < 128;
    },
    onChange: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy: () => {
      observer.disconnect();
      clearInterval(timer);
      listeners.clear();
    },
  };
}
export type CardTheme = ReturnType<typeof createCardTheme>;
